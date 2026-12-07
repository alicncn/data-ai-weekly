import type { Fetcher, RawItem } from "../types.js";

interface HnHit {
  objectID: string;
  title?: string;
  url?: string | null;
  points?: number;
  num_comments?: number;
  created_at_i?: number;
  author?: string;
}

/**
 * Hacker News stories (Algolia search API) for each configured query,
 * created inside the window and above minPoints.
 */
export const fetchHackerNews: Fetcher = async (source, ctx) => {
  const since = Math.floor(ctx.window.since.getTime() / 1000);
  const until = Math.floor(ctx.window.until.getTime() / 1000);
  const min = source.minPoints ?? 50;
  const byId = new Map<string, RawItem>();
  const queries = source.queries ?? [];
  let failures = 0;
  for (const q of queries) {
    const params = new URLSearchParams({
      query: q,
      tags: "story",
      numericFilters: `created_at_i>${since},created_at_i<${until},points>=${min}`,
      // Match the query in the title only; story text and URLs are too noisy.
      restrictSearchableAttributes: "title",
      typoTolerance: "false",
      hitsPerPage: "50",
    });
    let hits: HnHit[];
    try {
      hits = (await ctx.http.json<{ hits: HnHit[] }>(`${source.url}?${params}`)).hits ?? [];
    } catch (err) {
      ctx.log(`  ${source.id}: query "${q}" failed: ${(err as Error).message}`);
      if (++failures === queries.length) throw new Error(`all ${failures} queries failed (last: ${(err as Error).message})`);
      continue;
    }
    for (const h of hits) {
      if (!h.title || byId.has(h.objectID)) continue;
      const hnUrl = `https://news.ycombinator.com/item?id=${h.objectID}`;
      byId.set(h.objectID, {
        url: h.url || hnUrl,
        title: h.title,
        authors: [],
        publishedAt: h.created_at_i ? new Date(h.created_at_i * 1000) : undefined,
        signals: { hnPoints: h.points ?? 0, hnComments: h.num_comments ?? 0, hnUrl },
      });
    }
  }
  return [...byId.values()];
};
