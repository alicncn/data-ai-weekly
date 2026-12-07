import { ymd } from "../../lib/dates.js";
import { truncate } from "../../lib/text.js";
import type { Fetcher, RawItem } from "../types.js";

interface HfDailyPaper {
  title?: string;
  publishedAt?: string;
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    upvotes?: number;
    publishedAt?: string;
    authors?: { name?: string }[];
  };
}

/** Hugging Face Daily Papers: one request per day in the window; upvotes are the signal. */
export const fetchHfPapers: Fetcher = async (source, ctx) => {
  const days: Date[] = [];
  for (let d = new Date(ctx.window.since); d <= ctx.window.until; d = new Date(d.getTime() + 86_400_000)) days.push(d);
  const out: RawItem[] = [];
  let failures = 0;
  for (const day of days) {
    let rows: HfDailyPaper[];
    try {
      rows = await ctx.http.json<HfDailyPaper[]>(`${source.url}?date=${ymd(day)}&limit=100`);
    } catch (err) {
      ctx.log(`  ${source.id}: ${ymd(day)} failed: ${(err as Error).message}`);
      if (++failures === days.length) throw new Error(`all ${failures} days failed (last: ${(err as Error).message})`);
      continue;
    }
    for (const row of rows) {
      const p = row.paper;
      if (!p?.id) continue;
      // Listing day (clamped to the window) is the relevant date for "this week".
      const listed = new Date(Math.min(new Date(`${ymd(day)}T12:00:00Z`).getTime(), ctx.window.until.getTime()));
      out.push({
        url: `https://arxiv.org/abs/${p.id}`,
        arxivId: p.id,
        title: (p.title ?? row.title ?? "").trim(),
        summary: truncate((p.summary ?? "").replace(/\s+/g, " ").trim(), 600),
        authors: (p.authors ?? []).map((a) => a.name ?? "").filter(Boolean),
        publishedAt: listed,
        signals: { hfUpvotes: p.upvotes ?? 0 },
      });
    }
  }
  return out;
};
