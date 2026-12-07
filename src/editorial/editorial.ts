import { createHash } from "node:crypto";
import { linkStatusFromHttp } from "../collect/collect.js";
import { parseDate } from "../lib/dates.js";
import { mapLimit, type Http } from "../lib/http.js";
import type { CollectionResult, Item } from "../lib/schema.js";
import { truncate } from "../lib/text.js";
import { canonicalUrl, stripTracking } from "../lib/url.js";
import type { Llm } from "./llm.js";
import { DISCOVER_SYSTEM, SCREEN_SYSTEM, SELECT_SYSTEM } from "./prompts.js";
import {
  DiscoveryResult,
  EditorialResult,
  ScreenBatch,
  Selection,
  type Discovered,
  type ScoredItem,
  type ScreenVerdict,
} from "./schema.js";

export interface EditorialOptions {
  llm: Llm & { model?: string };
  http: Http;
  collection: CollectionResult;
  /** Look for stories the feeds missed with web search (default true). */
  discover?: boolean;
  batchSize?: number;
  concurrency?: number;
  /** How many screened items go to the final selection. */
  poolSize?: number;
  log?: (msg: string) => void;
}

const clamp = (n: number) => Math.max(0, Math.min(10, Number.isFinite(n) ? n : 0));

/**
 * 0-10. Relevance and practical value lead; hype costs points; community
 * attention adds at most one point.
 */
export function editorialScore(v: ScreenVerdict | undefined, item: Item): number {
  if (!v) return 0;
  const base = 0.4 * clamp(v.relevance) + 0.35 * clamp(v.practicalValue) + 0.25 * clamp(v.importance);
  const s = item.signals;
  const attention = Math.max(s.hfUpvotes ?? 0, s.hnPoints ?? 0, s.redditScore ?? 0);
  const bonus = Math.min(1, Math.log10(1 + attention) / 3);
  return Math.round((base + bonus - (v.isHype ? 2 : 0)) * 100) / 100;
}

function candidateLine(it: Item): string {
  const s = it.signals;
  const sig = [s.hfUpvotes && `HF ${s.hfUpvotes}`, s.hnPoints && `HN ${s.hnPoints}`, s.redditScore && `Reddit ${s.redditScore}`]
    .filter(Boolean)
    .join(", ");
  return JSON.stringify({
    id: it.id,
    title: it.title,
    source: it.sourceName,
    date: it.publishedAt.slice(0, 10),
    url: it.url,
    ...(sig ? { signals: sig } : {}),
    summary: truncate(it.summary, 400),
  });
}

/** Turn a web-search find into a candidate (or undefined when outside the window or a duplicate). */
export function discoveredToItem(d: Discovered, since: Date, until: Date, known: Set<string>): Item | undefined {
  let url: URL;
  try {
    url = stripTracking(new URL(d.url));
  } catch {
    return undefined;
  }
  const date = parseDate(d.publishedDate);
  // Allow one day of slack for time zones.
  if (!date || date.getTime() < since.getTime() - 86_400_000 || date.getTime() > until.getTime() + 86_400_000) return undefined;
  const key = canonicalUrl(url.toString());
  if (known.has(key)) return undefined;
  known.add(key);
  return {
    id: createHash("sha1").update(key).digest("hex").slice(0, 12),
    url: url.toString(),
    canonicalUrl: key,
    title: d.title,
    summary: d.summary,
    authors: [],
    publishedAt: date.toISOString(),
    sourceId: "web-search",
    sourceName: d.publisher,
    category: d.category,
    alsoSeenIn: [],
    signals: {},
    score: 0,
    linkStatus: "unchecked",
    shortlisted: false,
  };
}

export async function runEditorial(opts: EditorialOptions): Promise<EditorialResult> {
  const log = opts.log ?? (() => {});
  const { collection, llm, http } = opts;
  const since = new Date(collection.since);
  const until = new Date(collection.until);
  const window = `${collection.since.slice(0, 10)} to ${collection.until.slice(0, 10)}`;
  const items: Item[] = [...collection.items];

  // 1. Discovery: what did the feeds miss?
  let discovered = 0;
  if (opts.discover ?? true) {
    log("Searching the web for stories the feeds missed…");
    const covered = [...items]
      .sort((a, b) => b.score - a.score)
      .slice(0, 250)
      .map((i) => `- ${i.title} (${i.sourceName})`)
      .join("\n");
    try {
      const res = await llm.json({
        label: "discover",
        system: DISCOVER_SYSTEM,
        tools: ["WebSearch"],
        effort: "medium",
        schema: DiscoveryResult,
        prompt: `Date window: ${window} (today is ${collection.until.slice(0, 10)}).\n\nAlready covered:\n${covered}\n\nFind the important developments in this window that are missing above.`,
      });
      const known = new Set(items.map((i) => i.canonicalUrl));
      const fresh = res.items.map((d) => discoveredToItem(d, since, until, known)).filter((i): i is Item => !!i);
      await mapLimit(fresh, 8, async (it) => {
        it.linkStatus = linkStatusFromHttp(await http.status(it.url));
      });
      const ok = fresh.filter((i) => i.linkStatus !== "broken");
      items.push(...ok);
      discovered = ok.length;
      log(`  web search added ${ok.length} item(s) (${res.items.length - ok.length} dropped: duplicate, outside window or broken link)`);
    } catch (err) {
      log(`  web search failed, continuing with feed items only: ${(err as Error).message}`);
    }
  }

  // 2. Screening: score every candidate.
  const batchSize = opts.batchSize ?? 50;
  const batches: Item[][] = [];
  for (let i = 0; i < items.length; i += batchSize) batches.push(items.slice(i, i + batchSize));
  log(`Screening ${items.length} candidates in ${batches.length} batches…`);
  const verdicts = new Map<string, ScreenVerdict>();
  let screenFailures = 0;
  await mapLimit(batches, opts.concurrency ?? 3, async (batch, bi) => {
    try {
      const res = await llm.json({
        label: `screen ${bi + 1}/${batches.length}`,
        system: SCREEN_SYSTEM,
        effort: "low",
        schema: ScreenBatch,
        prompt: `Candidates (one JSON object per line):\n${batch.map(candidateLine).join("\n")}`,
      });
      for (const v of res.results) verdicts.set(v.id, v);
    } catch (err) {
      screenFailures++;
      log(`  batch ${bi + 1} failed: ${(err as Error).message}`);
    }
  });

  if (verdicts.size === 0) throw new Error(`screening failed for all ${batches.length} batches; see the log above`);
  const scored: ScoredItem[] = items
    .map((it) => ({ ...it, verdict: verdicts.get(it.id), editorialScore: editorialScore(verdicts.get(it.id), it) }))
    .sort((a, b) => b.editorialScore - a.editorialScore);

  // 3. Verify links of the pool (feed items outside the Phase 1 shortlist are unchecked).
  const poolSize = opts.poolSize ?? 40;
  const pool: ScoredItem[] = [];
  for (const it of scored) {
    if (pool.length >= poolSize) break;
    if (!it.verdict) continue;
    if (it.linkStatus === "unchecked") it.linkStatus = linkStatusFromHttp(await http.status(it.url));
    if (it.linkStatus !== "broken") pool.push(it);
  }

  // 4. Selection.
  log(`Selecting the episode from the top ${pool.length}…`);
  const selection = await llm.json({
    label: "select",
    system: SELECT_SYSTEM,
    effort: "high",
    schema: Selection,
    prompt:
      `Week: ${window}.\n\nScreened candidates, best first (one JSON object per line):\n` +
      pool
        .map((it) => {
          const v = it.verdict!;
          return candidateLine(it).replace(/}$/, `,"topic":${JSON.stringify(v.topic)},"editorialScore":${it.editorialScore},"note":${JSON.stringify(v.reason)}}`);
        })
        .join("\n"),
  });

  // Keep only ids that exist; Claude must not invent references.
  const byId = new Map(scored.map((i) => [i.id, i]));
  selection.stories = selection.stories
    .filter((s) => byId.has(s.id))
    .map((s) => ({ ...s, relatedIds: s.relatedIds.filter((r) => byId.has(r) && r !== s.id) }));
  if (!selection.stories.length) throw new Error("selection referenced no known candidates");
  const references: Record<string, ScoredItem> = {};
  for (const s of selection.stories) for (const id of [s.id, ...s.relatedIds]) references[id] = byId.get(id)!;
  if (byId.has(selection.deepDive.id)) references[selection.deepDive.id] = byId.get(selection.deepDive.id)!;

  return EditorialResult.parse({
    week: collection.week,
    since: collection.since,
    until: collection.until,
    generatedAt: new Date().toISOString(),
    model: llm.model ?? "unknown",
    selection,
    references,
    shortlist: pool,
    stats: { candidates: items.length, discovered, screened: verdicts.size, screenFailures },
  });
}
