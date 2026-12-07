import { isoWeekLabel, type Window } from "../lib/dates.js";
import { mapLimit, type Http } from "../lib/http.js";
import { CollectionResult, type Item, type SourceRunReport, type SourcesFile } from "../lib/schema.js";
import { FETCHERS } from "./fetchers/index.js";
import { isDropped, mergeDuplicates, pickShortlist, rankItems, toItem, type Dropped } from "./rank.js";

export interface CollectOptions {
  http: Http;
  config: SourcesFile;
  until?: Date;
  /** Check that shortlisted links resolve (default true). */
  verifyLinks?: boolean;
  /** Only run these source ids. */
  only?: string[];
  log?: (msg: string) => void;
}

export function linkStatusFromHttp(status: number): Item["linkStatus"] {
  if (status >= 200 && status < 400) return "ok";
  // Reachable, but the site refuses automated clients (common behind CDNs).
  if (status === 401 || status === 403 || status === 429) return "bot-blocked";
  return "broken";
}

export async function collect(opts: CollectOptions): Promise<CollectionResult> {
  const log = opts.log ?? (() => {});
  const until = opts.until ?? new Date();
  const since = new Date(until.getTime() - opts.config.window.days * 86_400_000);
  const window: Window = { since, until };
  const sources = opts.config.sources.filter((s) => s.enabled && (!opts.only || opts.only.includes(s.id)));
  const weights = new Map(opts.config.sources.map((s) => [s.id, s.weight]));

  const reports: SourceRunReport[] = [];
  const items: Item[] = [];
  const dropped: Dropped[] = [];

  // Sources run in parallel (bounded); each fetcher handles its own pacing.
  await mapLimit(sources, 6, async (source) => {
    const started = Date.now();
    try {
      const raws = await FETCHERS[source.kind](source, { http: opts.http, window, log });
      let inWin = 0;
      for (const raw of raws) {
        const r = toItem(raw, source, window);
        if (isDropped(r)) {
          if (!/(outside window|off-topic)$/.test(r.reason)) dropped.push(r);
        } else {
          items.push(r);
          inWin++;
        }
      }
      reports.push({ sourceId: source.id, ok: true, fetched: raws.length, inWindow: inWin, ms: Date.now() - started });
      log(`✓ ${source.id}: ${raws.length} fetched, ${inWin} in window`);
    } catch (err) {
      const message = (err as Error).message;
      reports.push({ sourceId: source.id, ok: false, fetched: 0, inWindow: 0, error: message, ms: Date.now() - started });
      log(`✗ ${source.id}: ${message}`);
    }
  });

  const ranked = rankItems(mergeDuplicates(items, weights), weights);
  const shortlist = pickShortlist(ranked, opts.config.shortlist.overall, opts.config.shortlist.perCategory);
  for (const it of ranked) it.shortlisted = shortlist.has(it.id);

  if (opts.verifyLinks ?? true) {
    const toCheck = ranked.filter((i) => i.shortlisted);
    log(`Checking ${toCheck.length} shortlisted links…`);
    await mapLimit(toCheck, 8, async (it) => {
      it.linkStatus = linkStatusFromHttp(await opts.http.status(it.url));
    });
  }

  // Broken links never reach the script: drop them and record why.
  const final = ranked.filter((it) => {
    if (it.linkStatus !== "broken") return true;
    dropped.push({ url: it.url, title: it.title, reason: `${it.sourceId}: link check failed` });
    return false;
  });

  reports.sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  return CollectionResult.parse({
    week: isoWeekLabel(until),
    since: since.toISOString(),
    until: until.toISOString(),
    generatedAt: new Date().toISOString(),
    items: final,
    dropped,
    sources: reports,
  });
}
