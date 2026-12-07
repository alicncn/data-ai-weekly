import { z } from "zod";

/** High-level buckets used for ranking and, later, for structuring the video. */
export const Category = z.enum(["papers", "newsletters", "labs", "data-engineering", "community"]);
export type Category = z.infer<typeof Category>;

export const SourceKind = z.enum(["rss", "html-index", "arxiv", "hf-papers", "hackernews", "reddit"]);
export type SourceKind = z.infer<typeof SourceKind>;

export const SourceConfig = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  category: Category,
  kind: SourceKind,
  url: z.string().url(),
  /** Relative importance of this source (1 = normal). */
  weight: z.number().positive().default(1),
  enabled: z.boolean().default(true),
  notes: z.string().optional(),
  /** html-index: regex an article link (absolute URL) must match. */
  linkPattern: z.string().optional(),
  /** html-index: regex for links to skip (category pages etc.). */
  excludePattern: z.string().optional(),
  /** html-index: max article pages to open per run. */
  maxArticles: z.number().int().positive().default(20),
  /** arxiv: categories to query, e.g. cs.LG. */
  categories: z.array(z.string()).optional(),
  /** hackernews: search queries. */
  queries: z.array(z.string()).optional(),
  /** Keep only items whose title matches this regex (case-insensitive). */
  titlePattern: z.string().optional(),
  /** Drop items whose title matches this regex (case-insensitive). */
  titleExclude: z.string().optional(),
  /** hackernews / reddit: minimum points to count. */
  minPoints: z.number().int().nonnegative().optional(),
});
export type SourceConfig = z.infer<typeof SourceConfig>;

export const SourcesFile = z.object({
  window: z.object({ days: z.number().int().positive().default(7) }).default({ days: 7 }),
  shortlist: z
    .object({
      /** Best N items overall. */
      overall: z.number().int().positive().default(60),
      /** Plus the best N items of each category. */
      perCategory: z.number().int().positive().default(12),
    })
    .default({ overall: 60, perCategory: 12 }),
  sources: z.array(SourceConfig),
});
export type SourcesFile = z.infer<typeof SourcesFile>;

export const Signals = z.object({
  hfUpvotes: z.number().optional(),
  hnPoints: z.number().optional(),
  hnComments: z.number().optional(),
  hnUrl: z.string().optional(),
  redditScore: z.number().optional(),
  redditComments: z.number().optional(),
  redditUrl: z.string().optional(),
});
export type Signals = z.infer<typeof Signals>;

export const LinkStatus = z.enum(["ok", "bot-blocked", "broken", "unchecked"]);
export type LinkStatus = z.infer<typeof LinkStatus>;

/** One candidate article / paper / post found during collection. */
export const Item = z.object({
  id: z.string(),
  url: z.string().url(),
  canonicalUrl: z.string(),
  title: z.string().min(1),
  summary: z.string().default(""),
  authors: z.array(z.string()).default([]),
  publishedAt: z.string().datetime({ offset: true }),
  sourceId: z.string(),
  sourceName: z.string(),
  category: Category,
  arxivId: z.string().optional(),
  /** Other sources that also surfaced this item. */
  alsoSeenIn: z.array(z.string()).default([]),
  signals: Signals.default({}),
  score: z.number().default(0),
  linkStatus: LinkStatus.default("unchecked"),
  /** In the shortlist handed to the script-writing step. */
  shortlisted: z.boolean().default(false),
});
export type Item = z.infer<typeof Item>;

export const SourceRunReport = z.object({
  sourceId: z.string(),
  ok: z.boolean(),
  fetched: z.number(),
  inWindow: z.number(),
  error: z.string().optional(),
  ms: z.number(),
});
export type SourceRunReport = z.infer<typeof SourceRunReport>;

export const CollectionResult = z.object({
  week: z.string(),
  since: z.string(),
  until: z.string(),
  generatedAt: z.string(),
  items: z.array(Item),
  dropped: z.array(z.object({ url: z.string(), title: z.string(), reason: z.string() })),
  sources: z.array(SourceRunReport),
});
export type CollectionResult = z.infer<typeof CollectionResult>;
