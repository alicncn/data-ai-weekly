import { z } from "zod";

export const SegmentType = z.enum(["intro", "story", "deep-dive", "outro"]);

export const Segment = z.object({
  type: SegmentType,
  /** Editorial story id this segment covers (story / deep-dive). */
  storyId: z.string().optional(),
  heading: z.string(),
  /** Exactly what the narrator says. */
  narration: z.string(),
  /** Short bullets shown on screen while this segment plays (max 3). */
  onScreen: z.array(z.string()),
  /** Terms shown as a small explainer card. */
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
  week: z.string(),
  generatedAt: z.string(),
  model: z.string(),
  wordsPerMinute: z.number(),
  segments: z.array(
    Segment.extend({ words: z.number(), estimatedSeconds: z.number() }),
  ),
  totalWords: z.number(),
  estimatedSeconds: z.number(),
  /** Numbered reference list for the video description. */
  references: z.array(z.object({ n: z.number(), title: z.string(), source: z.string(), url: z.string() })),
  warnings: z.array(z.string()),
});
export type Script = z.infer<typeof Script>;
