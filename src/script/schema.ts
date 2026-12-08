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
  "clipping", // intro only: light up a story's clipping on the front page
  "kinetic", // big words and numbers slamming in
  "before-after", // split screen: the old way struck out, the new way
  "flow", // logos in a row with data streaming between them
  "bars", // bars growing, ranked, one highlighted
  "timeline", // dated events lighting up along a line
  "model-card", // a spec card whose rows fill in one by one
  "stack", // tilted 3D layers, one lifting out
  "post", // a redrawn post or announcement on a phone
  "clash", // two logos colliding ("vs") or locking together ("+")
  "concept", // a ready-made concept animation (see Concept)
  "embedding", // a rotating 3D cloud of clustered points; a query lands among its nearest neighbours
  "figure", // a real figure from an arXiv paper whose licence allows reuse, with a credit line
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

export const ConceptName = z.enum(["moe", "quantization", "batching-noise", "cache-ttl", "zero-etl", "engine-swap"]);

const Timer = z.object({ name: z.string(), minutes: z.number(), entity: z.string().optional() });

/** Parameters of a concept animation; only those of `name` are used. */
export const Concept = z.object({
  name: ConceptName,
  /** One short line shown under the animation. */
  caption: z.string().optional(),
  /** moe: experts in the layer, experts used per token, total and active parameter labels ("~35B", "~3.8B"). */
  experts: z.number().optional(),
  active: z.number().optional(),
  total: z.string().optional(),
  activeLabel: z.string().optional(),
  /** quantization: formats from biggest to smallest, with bits per weight. */
  steps: z.array(z.object({ label: z.string(), bits: z.number() })).optional(),
  /** batching-noise: how many runs are shown, how many of them match, and the headline stat ("32%"). */
  runs: z.number().optional(),
  same: z.number().optional(),
  stat: z.string().optional(),
  /** cache-ttl: two cache lifetimes compared over an idle gap. */
  a: Timer.optional(),
  b: Timer.optional(),
  gapMinutes: z.number().optional(),
  /** zero-etl: source and target entities, and the middle step that goes away. */
  from: z.string().optional(),
  to: z.string().optional(),
  middle: z.string().optional(),
  /** engine-swap: the service, its old and new engine, and the claimed gain ("up to 2x"). */
  service: z.string().optional(),
  oldEngine: z.string().optional(),
  newEngine: z.string().optional(),
  gain: z.string().optional(),
});
export type Concept = z.infer<typeof Concept>;

const Side = z.object({ title: z.string(), steps: z.array(z.string()) });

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
  /** source-page: push in on the highlighted phrase. */
  zoom: z.boolean().optional(),
  /** model-card / post / clash / bars: the main entity (logo). */
  entity: z.string().optional(),
  /** kinetic: 1-3 short lines; accent colours one. */
  lines: z.array(z.object({ text: z.string(), accent: z.boolean().optional() })).optional(),
  /** before-after */
  before: Side.optional(),
  after: Side.optional(),
  /** bars: ranked values; unit such as "%" or " pts". */
  bars: z.array(z.object({ label: z.string(), value: z.number(), entity: z.string().optional(), highlight: z.boolean().optional() })).optional(),
  unit: z.string().optional(),
  /** timeline */
  events: z.array(z.object({ date: z.string(), label: z.string(), entity: z.string().optional() })).optional(),
  /** model-card: spec rows; tag such as the licence. */
  rows: z.array(z.object({ k: z.string(), v: z.string() })).optional(),
  tag: z.string().optional(),
  /** stack: layers bottom to top; focus (above) names the one that lifts out. */
  layers: z.array(z.object({ label: z.string(), entity: z.string().optional() })).optional(),
  /** clash: the two entities; "vs" for rivals, "join" for a combination. */
  left: z.string().optional(),
  right: z.string().optional(),
  mode: z.enum(["vs", "join"]).optional(),
  /** concept */
  concept: Concept.optional(),
  /** embedding: 3-4 short cluster names and a short example query. */
  embedding: z.object({ labels: z.array(z.string()), query: z.string() }).optional(),
  /**
   * figure: the paper's arXiv id and the figure label exactly as listed in the
   * plan ("Figure 2"); title = one short line on what to look at. src, credit,
   * aspect and unmodified are filled in by the pipeline, never by the writer.
   */
  figure: z.object({
    paper: z.string(),
    label: z.string(),
    src: z.string().optional(),
    credit: z.string().optional(),
    aspect: z.number().optional(),
    unmodified: z.boolean().optional(),
  }).optional(),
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

const Score = z.number().min(1).max(5);

/** Title options and the thumbnail text, written in the same call as the script. */
export const Packaging = z.object({
  /** Five candidate titles, each scored 1-5; the chosen one is also `title`. */
  titles: z.array(z.object({ title: z.string(), curiosity: Score, clarity: Score, honesty: Score })),
  thumbnail: z.object({
    /** 1-3 short lines (at most 6 words in all); accent marks the one line to highlight. */
    lines: z.array(z.object({ text: z.string(), accent: z.boolean().optional() })),
    /** 1-2 companies or products whose logos go on the thumbnail. */
    entities: z.array(z.string()),
  }),
});
export type Packaging = z.infer<typeof Packaging>;

/** What Claude returns. */
export const ScriptDraft = z.object({
  title: z.string(),
  segments: z.array(Segment),
  packaging: Packaging.optional(),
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
