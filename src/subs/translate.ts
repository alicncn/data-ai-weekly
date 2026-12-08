import { z } from "zod";
import type { Llm } from "../editorial/llm.js";
import { CAPTION_RULES, checkCaptions, checkTranslation, type CaptionIssue } from "../qc/captions.js";
import { wrap, type Cue } from "../voice/srt.js";

/**
 * Turkish subtitles from the English narration.srt: same cues, same times,
 * one Claude call (plus one short fix-up call only for cues that read too
 * fast). Checked locally for cue count, timing, untranslated lines and
 * reading speed. Idea adapted from Odysseus translate.mjs (MIT, see CREDITS.md).
 */

export const Translation = z.object({
  cues: z.array(z.object({ i: z.number().int(), tr: z.string() })),
});

/** Most characters (no spaces) a cue can hold and still be read in its time. */
export const budget = (c: Cue) => Math.max(8, Math.floor((c.end - c.start) * CAPTION_RULES.maxCps));

export const SYSTEM = `You translate English YouTube subtitles for a weekly Data & AI news show into natural, fluent Turkish subtitles.
Rules:
- Translate each cue on its own, keeping its meaning; never move content between cues. Return exactly one entry per input cue, with the same i.
- Subtitles are read, not heard: write short, plain Turkish (the register of a good tech journalist). Condense when needed; drop filler, never facts, numbers or names.
- Each cue has a "max" character budget (spaces not counted). Stay at or under it.
- Keep product, company, model, library and paper names as written in English (OpenAI, Amazon Redshift, Qwen3, Apache Iceberg). Add Turkish suffixes with an apostrophe (OpenAI'ın, Redshift'te).
- Keep established English technical terms where Turkish engineers use them (benchmark, fine-tuning, token, embedding, pipeline), otherwise use the common Turkish term.
- Numbers: Turkish decimal comma (2,5), percent before the number (%40).
- No line breaks; plain text only.`;

export interface TranslateResult {
  cues: Cue[];
  issues: CaptionIssue[];
  calls: number;
}

export async function translateToTurkish(llm: Llm, master: Cue[], log: (m: string) => void = () => {}): Promise<TranslateResult> {
  const flat = (t: string) => t.replace(/\s*\n\s*/g, " ").trim();
  const input = master.map((c, i) => ({ i, en: flat(c.text), max: budget(c) }));
  const first = await llm.json({
    label: "subtitles-tr",
    system: SYSTEM,
    prompt: `Translate these ${input.length} subtitle cues into Turkish. Return {"cues":[{"i":0,"tr":"..."}, ...]}.\n\n${JSON.stringify(input)}`,
    schema: Translation,
    effort: "low",
  });
  let calls = 1;
  const tr = new Map<number, string>();
  for (const c of first.cues) if (c.i >= 0 && c.i < master.length && c.tr.trim()) tr.set(c.i, flat(c.tr));

  const chars = (t: string) => t.replace(/\s+/g, "").length;
  const redo = input.filter((c) => !tr.has(c.i) || chars(tr.get(c.i)!) > c.max);
  if (redo.length) {
    log(`  ${redo.length} cue(s) missing or over budget; asking for shorter versions`);
    const fix = await llm.json({
      label: "subtitles-tr-fix",
      system: SYSTEM,
      prompt: `These cues are missing or too long to read in time. Give a shorter Turkish version of each, at or under "max" characters (spaces not counted). Return {"cues":[{"i":..,"tr":"..."}]}.\n\n${JSON.stringify(redo.map((c) => ({ ...c, too_long: tr.get(c.i) })))}`,
      schema: Translation,
      effort: "low",
    });
    calls++;
    for (const c of fix.cues) if (c.i >= 0 && c.i < master.length && c.tr.trim()) tr.set(c.i, flat(c.tr));
  }

  const cues = master.map((c, i) => ({ start: c.start, end: c.end, text: wrap(tr.get(i) ?? "") }));
  const issues = [...checkTranslation(master, cues), ...checkCaptions(cues)];
  return { cues, issues, calls };
}
