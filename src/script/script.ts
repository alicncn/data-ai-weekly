import type { Llm } from "../editorial/llm.js";
import type { EditorialResult } from "../editorial/schema.js";
import { SCRIPT_SYSTEM } from "./prompts.js";
import { Script, ScriptDraft } from "./schema.js";

export interface ScriptOptions {
  llm: Llm & { model?: string };
  editorial: EditorialResult;
  wordsPerMinute?: number;
  minWords?: number;
  maxWords?: number;
  log?: (msg: string) => void;
}

/** Measured pace of the cloned voice (W50: 1,468 words in 12:03 of speech). */
export const DEFAULT_WPM = 120;

/**
 * Word budget that keeps the episode under 10 minutes: speech of 8:30-9:30
 * plus room for the pauses between segments.
 */
export function wordBudget(wpm: number): { min: number; max: number } {
  return { min: Math.floor((wpm * 510) / 60), max: Math.floor((wpm * 562) / 60) };
}

export const countWords = (s: string) => (s.trim().match(/\S+/g) ?? []).length;

/** The editor's plan as compact text for the script prompt. */
export function planText(e: EditorialResult): string {
  const lines = [`Week: ${e.since.slice(0, 10)} to ${e.until.slice(0, 10)}`, `Theme: ${e.selection.theme}`, "TL;DR:", ...e.selection.tldr.map((t) => `- ${t}`), ""];
  for (const s of e.selection.stories) {
    const it = e.references[s.id]!;
    lines.push(
      `STORY id=${s.id} section=${s.section}`,
      `Headline: ${s.headline}`,
      `Primary link: ${it.url} (${it.sourceName}, ${it.publishedAt.slice(0, 10)})`,
      `Source summary: ${it.summary}`,
      `Why it matters: ${s.whyItMatters}`,
      `Practical takeaway: ${s.practicalTakeaway}`,
      ...(s.terms.length ? [`Terms: ${s.terms.map((t) => `${t.term} = ${t.explanation}`).join("; ")}`] : []),
      ...(s.relatedIds.length ? [`Related links: ${s.relatedIds.map((id) => `${e.references[id]!.url} (${e.references[id]!.sourceName})`).join(", ")}`] : []),
      "",
    );
  }
  const dd = e.references[e.selection.deepDive.id];
  if (dd) lines.push(`DEEP DIVE id=${dd.id}: ${dd.title} — ${dd.url}`, `Why: ${e.selection.deepDive.reason}`);
  return lines.join("\n");
}

/** Numbered reference list in the order the episode uses them. */
export function referenceList(e: EditorialResult) {
  const ids: string[] = [];
  for (const s of e.selection.stories) for (const id of [s.id, ...s.relatedIds]) if (!ids.includes(id)) ids.push(id);
  if (!ids.includes(e.selection.deepDive.id) && e.references[e.selection.deepDive.id]) ids.push(e.selection.deepDive.id);
  return ids.map((id, i) => ({ n: i + 1, title: e.references[id]!.title, source: e.references[id]!.sourceName, url: e.references[id]!.url }));
}

/** Check a draft against the plan; returns problems that are worth a revision. */
export function checkDraft(d: ScriptDraft, e: EditorialResult, minWords: number, maxWords: number): string[] {
  const problems: string[] = [];
  const words = d.segments.reduce((n, s) => n + countWords(s.narration), 0);
  if (words < minWords || words > maxWords) problems.push(`narration is ${words} words; it must be ${minWords}-${maxWords}`);
  const covered = new Set(d.segments.map((s) => s.storyId));
  const missing = e.selection.stories.filter((s) => !covered.has(s.id)).map((s) => s.headline);
  if (missing.length) problems.push(`missing stories: ${missing.join("; ")}`);
  if (d.segments[0]?.type !== "intro") problems.push("first segment must be the intro");
  if (d.segments.at(-1)?.type !== "outro") problems.push("last segment must be the outro");
  return problems;
}

export async function writeScript(opts: ScriptOptions): Promise<Script> {
  const { llm, editorial } = opts;
  const log = opts.log ?? (() => {});
  const wpm = opts.wordsPerMinute ?? DEFAULT_WPM;
  const budget = wordBudget(wpm);
  const minWords = opts.minWords ?? budget.min;
  const maxWords = opts.maxWords ?? budget.max;
  const system = SCRIPT_SYSTEM.replace("{MIN_WORDS}", String(minWords)).replace("{MAX_WORDS}", String(maxWords)).replace("{WPM}", String(wpm));
  const plan = planText(editorial);

  log("Writing the script…");
  let draft = await llm.json({
    label: "script",
    system,
    tools: ["WebFetch"],
    effort: "high",
    schema: ScriptDraft,
    prompt: `Editor's plan:\n\n${plan}`,
  });

  // One revision at most, only when the draft breaks a hard rule (saves usage).
  let problems = checkDraft(draft, editorial, minWords, maxWords);
  if (problems.length) {
    log(`Revising: ${problems.join(" | ")}`);
    draft = await llm.json({
      label: "script-revise",
      system,
      effort: "medium",
      schema: ScriptDraft,
      prompt: `Editor's plan:\n\n${plan}\n\nYour draft:\n${JSON.stringify(draft)}\n\nFix these problems and return the full corrected script. Keep everything else as it is:\n- ${problems.join("\n- ")}`,
    });
    problems = checkDraft(draft, editorial, minWords, maxWords);
  }

  // Segments may only cite URLs from the editorial (traceable references).
  const known = new Set(Object.values(editorial.references).map((r) => r.url));
  const warnings = [...problems];
  const segments = draft.segments.map((s) => {
    const unknown = s.references.filter((u) => !known.has(u));
    if (unknown.length) warnings.push(`"${s.heading}" cited URLs outside the plan (removed): ${unknown.join(", ")}`);
    const story = s.storyId ? editorial.selection.stories.find((x) => x.id === s.storyId) : undefined;
    const refs = s.references.filter((u) => known.has(u));
    if (story && !refs.length) refs.push(editorial.references[story.id]!.url);
    const words = countWords(s.narration);
    return { ...s, onScreen: s.onScreen.slice(0, 3), references: refs, words, estimatedSeconds: Math.round((words / wpm) * 60) };
  });
  const totalWords = segments.reduce((n, s) => n + s.words, 0);

  return Script.parse({
    title: draft.title,
    week: editorial.week,
    generatedAt: new Date().toISOString(),
    model: llm.model ?? "unknown",
    wordsPerMinute: wpm,
    segments,
    totalWords,
    estimatedSeconds: Math.round((totalWords / wpm) * 60),
    references: referenceList(editorial),
    warnings,
  });
}
