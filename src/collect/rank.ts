import { createHash } from "node:crypto";
import { inWindow, type Window } from "../lib/dates.js";
import type { Item, Signals, SourceConfig } from "../lib/schema.js";
import { titleKey } from "../lib/text.js";
import { arxivIdFromUrl, canonicalUrl, stripTracking } from "../lib/url.js";
import type { RawItem } from "./types.js";

export interface Dropped {
  url: string;
  title: string;
  reason: string;
}

/** Turn a fetcher result into an Item, or explain why it was dropped. */
export function toItem(raw: RawItem, source: SourceConfig, window: Window): Item | Dropped {
  const base = { url: raw.url, title: raw.title };
  if (!raw.publishedAt) return { ...base, reason: `${source.id}: no publication date` };
  if (!inWindow(raw.publishedAt, window)) return { ...base, reason: `${source.id}: outside window` };
  let url: URL;
  try {
    url = new URL(raw.url);
  } catch {
    return { ...base, reason: `${source.id}: invalid URL` };
  }
  if (!/^https?:$/.test(url.protocol)) return { ...base, reason: `${source.id}: unsupported URL scheme` };
  if (source.titlePattern && !new RegExp(source.titlePattern, "i").test(raw.title)) return { ...base, reason: `${source.id}: off-topic` };
  if (source.titleExclude && new RegExp(source.titleExclude, "i").test(raw.title)) return { ...base, reason: `${source.id}: off-topic` };
  const arxivId = raw.arxivId ?? arxivIdFromUrl(raw.url);
  const key = arxivId ? `arxiv:${arxivId}` : canonicalUrl(raw.url);
  return {
    id: createHash("sha1").update(key).digest("hex").slice(0, 12),
    url: stripTracking(url).toString(),
    canonicalUrl: key,
    title: raw.title.trim(),
    summary: raw.summary ?? "",
    authors: raw.authors ?? [],
    publishedAt: raw.publishedAt.toISOString(),
    sourceId: source.id,
    sourceName: source.name,
    category: source.category,
    arxivId,
    alsoSeenIn: [],
    signals: raw.signals ?? {},
    score: 0,
    linkStatus: "unchecked",
    shortlisted: false,
  };
}

export function isDropped(x: Item | Dropped): x is Dropped {
  return "reason" in x;
}

function mergeSignals(a: Signals, b: Signals): Signals {
  const out: Signals = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof Signals, Signals[keyof Signals]][]) {
    if (v === undefined) continue;
    const cur = out[k];
    if (typeof v === "number") {
      if (typeof cur !== "number" || v > cur) (out as Record<string, unknown>)[k] = v;
    } else if (cur === undefined) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

/**
 * Merge duplicates (same canonical URL / arXiv id, or identical title).
 * The primary copy is the one from the most authoritative source; community
 * posts (HN / Reddit) mostly contribute their signals.
 */
export function mergeDuplicates(items: Item[], weights: Map<string, number>): Item[] {
  const rank = (i: Item) => (i.category === "community" ? 0 : 1) * 100 + (weights.get(i.sourceId) ?? 1);
  const groups = new Map<string, Item[]>();
  const titleToKey = new Map<string, string>();
  for (const it of items) {
    const tk = titleKey(it.title);
    let key = it.canonicalUrl;
    if (!groups.has(key) && tk.length >= 20 && titleToKey.has(tk)) key = titleToKey.get(tk)!;
    if (tk.length >= 20 && !titleToKey.has(tk)) titleToKey.set(tk, key);
    const g = groups.get(key);
    if (g) g.push(it);
    else groups.set(key, [it]);
  }
  const out: Item[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => rank(b) - rank(a));
    const [primary, ...rest] = group as [Item, ...Item[]];
    const merged: Item = { ...primary, signals: { ...primary.signals }, alsoSeenIn: [...primary.alsoSeenIn] };
    for (const other of rest) {
      merged.signals = mergeSignals(merged.signals, other.signals);
      if (other.sourceId !== merged.sourceId && !merged.alsoSeenIn.includes(other.sourceId)) merged.alsoSeenIn.push(other.sourceId);
      if (other.summary.length > merged.summary.length) merged.summary = other.summary;
      if (!merged.authors.length) merged.authors = other.authors;
    }
    out.push(merged);
  }
  return out;
}

const log10p = (n: number | undefined) => Math.log10(1 + Math.max(0, n ?? 0));

/**
 * Heuristic weekly score. Source authority sets the floor; community
 * attention (HF upvotes, HN points, Reddit score) and being picked up by
 * several sources lift an item. The final editorial choice (importance and
 * practical value over hype) happens in the script-writing step.
 */
export function scoreItem(item: Item, sourceWeight: number): number {
  const s = item.signals;
  const score =
    10 * sourceWeight +
    12 * log10p(s.hfUpvotes) +
    8 * log10p(s.hnPoints) +
    3 * log10p(s.hnComments) +
    6 * log10p(s.redditScore) +
    2 * log10p(s.redditComments) +
    4 * item.alsoSeenIn.length;
  return Math.round(score * 10) / 10;
}

export function rankItems(items: Item[], weights: Map<string, number>): Item[] {
  return items
    .map((it) => ({ ...it, score: scoreItem(it, weights.get(it.sourceId) ?? 1) }))
    .sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt));
}

/** Ids of the best N overall plus the best M of each category. */
export function pickShortlist(ranked: Item[], overall: number, perCategory: number): Set<string> {
  const ids = new Set(ranked.slice(0, overall).map((i) => i.id));
  const perCat = new Map<string, number>();
  for (const it of ranked) {
    const n = perCat.get(it.category) ?? 0;
    if (n < perCategory) {
      ids.add(it.id);
      perCat.set(it.category, n + 1);
    }
  }
  return ids;
}
