import { truncate } from "../../lib/text.js";
import type { Fetcher, RawItem } from "../types.js";

interface RedditPost {
  title: string;
  url: string;
  permalink: string;
  score: number;
  num_comments: number;
  created_utc: number;
  is_self: boolean;
  selftext?: string;
  stickied?: boolean;
}

/** Top posts of the week from a subreddit's public JSON listing. */
export const fetchReddit: Fetcher = async (source, ctx) => {
  const data = await ctx.http.json<{ data: { children: { data: RedditPost }[] } }>(`${source.url}?t=week&limit=100`);
  const min = source.minPoints ?? 50;
  const out: RawItem[] = [];
  for (const { data: p } of data.data.children) {
    if (p.stickied || p.score < min) continue;
    const redditUrl = `https://www.reddit.com${p.permalink}`;
    out.push({
      url: p.is_self ? redditUrl : p.url,
      title: p.title,
      summary: truncate((p.selftext ?? "").replace(/\s+/g, " ").trim(), 600),
      publishedAt: new Date(p.created_utc * 1000),
      signals: { redditScore: p.score, redditComments: p.num_comments, redditUrl },
    });
  }
  return out;
};
