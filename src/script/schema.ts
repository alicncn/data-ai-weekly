import { z } from "zod";

/**
 * Episode format (v2): a cold open, the channel intro, three main stories,
 * a few short briefs, one rapid-fire round, one paper explained, and an outro.
 */
export const SegmentType = z.enum(["cold-open", "intro", "story", "brief", "quick-hits", "paper", "outro"]);
export type SegmentType = z.infer<typeof SegmentType>;

export const SceneKind = z.enum([
  "source-page", // a source page redrawn in a browser window, key phrase highlighted
  "headline", // minimal headline card with a source line
  "quote", // who said what, highlighted, with a source line
  "graph", // glowing nodes with logos, connected step by step
  "stat", // numbers counting up inside cards tied to an entity
  "compare", // two or three entities side by side with values
  "terminal", // a command, SQL or code typed in a terminal window
  "term", // small explainer bubble for a term
]);
export type SceneKind = z.infer<typeof SceneKind>;

export const Tone = z.enum(["neutral", "good", "risk"]);

export const GraphNode = z.object({
  id: z.string(),
  label: z.string(),
  /** Company, product or technology name for the logo badge (e.g. "DuckDB"). */
  entity: z.string().optional(),
  /** Generic icon for concepts without a logo (e.g. "database", "lock", "cpu"). */
  icon: z.string().optional(),
  tone: Tone.optional(),
  /** Card body: a short value such as "55B active" or "up to 2x". */
  value: z.string().optional(),
});

export const GraphEdge = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().optional(),
  /** "cut" shows a link being removed (e.g. an ETL step that goes away). */
  state: z.enum(["normal", "new", "cut"]).optional(),
});

export const Stat = z.object({
  label: z.string(),
  /** The number to count to; text around it goes in prefix / suffix. */
  value: z.number(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  entity: z.string().optional(),
  tone: Tone.optional(),
  /** Who claims it, e.g. "AWS claim". */
  note: z.string().optional(),
});

/**
 * One visual beat. It starts when the narrator says `cue` and lasts until the
 * next beat. Only the fields of its kind are used.
 */
export const Beat = z.object({
  /** 2-6 consecutive words copied exactly from this segment's narration. */
  cue: z.string(),
  kind: SceneKind,
  /** source-page / headline / quote: a URL from this segment's references. */
  sourceUrl: z.string().optional(),
  /** Exact phrase to highlight: from the source title (source-page, headline) or the quote. */
  highlight: z.string().optional(),
  /** headline: the card's title, if not the source title. */
  title: z.string().optional(),
  quote: z.object({ text: z.string(), speaker: z.string() }).optional(),
  /** graph: nodes and edges to ADD to this segment's diagram (it builds up beat by beat). */
  nodes: z.array(GraphNode).optional(),
  edges: z.array(GraphEdge).optional(),
  /** graph: the node the camera focuses on; the others blur. */
  focus: z.string().optional(),
  /** stat / compare */
  stats: z.array(Stat).optional(),
  /** terminal */
  code: z.object({ title: z.string(), lines: z.array(z.string()), highlight: z.string().optional() }).optional(),
  /** term */
  term: z.object({ term: z.string(), explanation: z.string() }).optional(),
});
export type Beat = z.infer<typeof Beat>;

export const Segment = z.object({
  type: SegmentType,
  /** Editorial story ids this segment covers (several for quick-hits). */
  storyIds: z.array(z.string()),
  /** Chapter title (YouTube chapters, on-screen label). */
  heading: z.string(),
  /** Exactly what the narrator says. */
  narration: z.string(),
  /** Visual plan, in narration order. */
  beats: z.array(Beat),
  /** Terms explained on screen (not in the narration). */
  terms: z.array(z.object({ term: z.string(), explanation: z.string() })),
  /** URLs this segment's claims rest on. */
  references: z.array(z.string()),
});
export type Segment = z.infer<typeof Segment>;

/** What Claude returns. */
export const ScriptDraft = z.object({
  title: z.string(),
  segments: z.array(Segment),
});
export type ScriptDraft = z.infer<typeof ScriptDraft>;

export const Script = ScriptDraft.extend({
  version: z.literal(2),
  week: z.string(),
  generatedAt: z.string(),
  model: z.string(),
  wordsPerMinute: z.number(),
  segments: z.array(Segment.extend({ words: z.number(), estimatedSeconds: z.number() })),
  totalWords: z.number(),
  estimatedSeconds: z.number(),
  /** Numbered reference list for the video description. */
  references: z.array(z.object({ n: z.number(), title: z.string(), source: z.string(), url: z.string() })),
  /** Tone check results (see tone.ts). */
  tone: z.object({ avgSentenceWords: z.number(), issues: z.array(z.string()) }),
  warnings: z.array(z.string()),
});
export type Script = z.infer<typeof Script>;
