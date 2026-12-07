import { z } from "zod";
import { Category, Item } from "../lib/schema.js";

/** Claude's verdict on one candidate (screening pass). */
export const ScreenVerdict = z.object({
  id: z.string(),
  relevance: z.number(),
  practicalValue: z.number(),
  importance: z.number(),
  isHype: z.boolean(),
  topic: z.string(),
  reason: z.string(),
});
export type ScreenVerdict = z.infer<typeof ScreenVerdict>;
export const ScreenBatch = z.object({ results: z.array(ScreenVerdict) });

/** A story Claude found with web search that the feeds missed. */
export const Discovered = z.object({
  url: z.string(),
  title: z.string(),
  publisher: z.string(),
  publishedDate: z.string(),
  category: Category,
  summary: z.string(),
});
export type Discovered = z.infer<typeof Discovered>;
export const DiscoveryResult = z.object({ items: z.array(Discovered) });

export const Section = z.enum(["top-story", "paper", "model-product", "data-engineering", "worth-reading"]);
export type Section = z.infer<typeof Section>;

export const Term = z.object({ term: z.string(), explanation: z.string() });

export const Story = z.object({
  id: z.string(),
  section: Section,
  headline: z.string(),
  whyItMatters: z.string(),
  practicalTakeaway: z.string(),
  /** Ids of other candidates covering the same news (kept as extra references). */
  relatedIds: z.array(z.string()),
  terms: z.array(Term),
});
export type Story = z.infer<typeof Story>;

export const Selection = z.object({
  theme: z.string(),
  tldr: z.array(z.string()),
  stories: z.array(Story),
  deepDive: z.object({ id: z.string(), reason: z.string() }),
});
export type Selection = z.infer<typeof Selection>;

export const ScoredItem = Item.extend({
  verdict: ScreenVerdict.optional(),
  editorialScore: z.number(),
});
export type ScoredItem = z.infer<typeof ScoredItem>;

export const EditorialResult = z.object({
  week: z.string(),
  since: z.string(),
  until: z.string(),
  generatedAt: z.string(),
  model: z.string(),
  selection: Selection,
  /** Every candidate referenced by the selection, keyed by id (the reference list). */
  references: z.record(z.string(), ScoredItem),
  /** Top of the screened pool, for transparency. */
  shortlist: z.array(ScoredItem),
  stats: z.object({ candidates: z.number(), discovered: z.number(), screened: z.number(), screenFailures: z.number() }),
});
export type EditorialResult = z.infer<typeof EditorialResult>;
