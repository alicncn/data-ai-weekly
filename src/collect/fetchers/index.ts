import type { SourceKind } from "../../lib/schema.js";
import type { Fetcher } from "../types.js";
import { fetchArxiv } from "./arxiv.js";
import { fetchHackerNews } from "./hackernews.js";
import { fetchHfPapers } from "./hfPapers.js";
import { fetchHtmlIndex } from "./htmlIndex.js";
import { fetchReddit } from "./reddit.js";
import { fetchRss } from "./rss.js";

export const FETCHERS: Record<SourceKind, Fetcher> = {
  rss: fetchRss,
  "html-index": fetchHtmlIndex,
  arxiv: fetchArxiv,
  "hf-papers": fetchHfPapers,
  hackernews: fetchHackerNews,
  reddit: fetchReddit,
};
