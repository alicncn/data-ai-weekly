import { sleep } from "../../lib/http.js";
import { parseFeed } from "./rss.js";
import { arxivIdFromUrl } from "../../lib/url.js";
import type { Fetcher, RawItem } from "../types.js";

function arxivStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

export function arxivQueryUrl(base: string, category: string, since: Date, until: Date, max: number): string {
  const q = `cat:${category} AND submittedDate:[${arxivStamp(since)} TO ${arxivStamp(until)}]`;
  const params = new URLSearchParams({
    search_query: q,
    sortBy: "submittedDate",
    sortOrder: "descending",
    max_results: String(max),
  });
  return `${base}?${params.toString()}`;
}

/**
 * Recent submissions per arXiv category via the official API (Atom).
 * arXiv asks for at most one request every 3 seconds.
 * Volume is large, so ranking relies on community signals (HF / HN / Reddit)
 * to lift the papers that matter.
 */
export const fetchArxiv: Fetcher = async (source, ctx) => {
  const cats = source.categories ?? [];
  const out: RawItem[] = [];
  for (const [i, cat] of cats.entries()) {
    if (i > 0) await sleep(3_100);
    const xml = await ctx.http.text(arxivQueryUrl(source.url, cat, ctx.window.since, ctx.window.until, source.maxArticles));
    for (const it of parseFeed(xml)) {
      const arxivId = arxivIdFromUrl(it.url);
      if (!arxivId) continue;
      out.push({ ...it, url: `https://arxiv.org/abs/${arxivId}`, arxivId });
    }
  }
  return out;
};
