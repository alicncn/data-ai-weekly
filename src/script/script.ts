import type { Llm } from "../editorial/llm.js";
import type { EditorialResult } from "../editorial/schema.js";
import { arxivIdFromUrl } from "../lib/url.js";
import type { PaperFigureSet } from "../visuals/arxiv.js";
import { SCRIPT_SYSTEM } from "./prompts.js";
import { Script, ScriptDraft, type Beat } from "./schema.js";
import { checkCues, checkTone } from "./tone.js";
import { capEmphasis, checkVariety, ungroundedNumbers } from "./variety.js";

export interface ScriptOptions {
  llm: Llm & { model?: string };
  editorial: EditorialResult;
  wordsPerMinute?: number;
  minWords?: number;
  maxWords?: number;
  /** Reusable paper figures by arXiv id (see visuals/arxiv.ts); none if omitted. */
  figures?: Record<string, PaperFigureSet>;
  log?: (msg: string) => void;
}

/** At most this many paper figures in one episode. */
export const MAX_FIGURES = 3;

/** arXiv ids of the plan's stories, related links and deep dive. */
export function planArxivIds(e: EditorialResult): string[] {
  const ids = [...e.selection.stories.flatMap((s) => [s.id, ...s.relatedIds]), e.selection.deepDive.id];
  return [...new Set(ids.map((id) => e.references[id]?.url).filter((u): u is string => !!u).map(arxivIdFromUrl).filter((x): x is string => !!x))];
}

/** "Figures you may show" lines for a story's links. */
function figureLines(urls: string[], figures: Record<string, PaperFigureSet>): string[] {
  const lines: string[] = [];
  for (const url of urls) {
    const id = arxivIdFromUrl(url);
    const set = id ? figures[id] : undefined;
    if (!set) continue;
    lines.push(`Figures you may show (arXiv ${set.id}):`, ...set.figures.map((f) => `- ${f.label}: ${f.caption.slice(0, 240)}`));
  }
  return lines;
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
export function planText(e: EditorialResult, figures: Record<string, PaperFigureSet> = {}): string {
  const lines = [`Week: ${e.since.slice(0, 10)} to ${e.until.slice(0, 10)}`, `Theme: ${e.selection.theme}`, "TL;DR:", ...e.selection.tldr.map((t) => `- ${t}`), ""];
  for (const s of e.selection.stories) {
    const it = e.references[s.id]!;
    lines.push(
      `STORY id=${s.id} section=${s.section}`,
      `Headline: ${s.headline}`,
      `Primary link: ${it.url} (${it.sourceName}, ${it.publishedAt.slice(0, 10)})`,
      `Source title: ${it.title}`,
      `Source summary: ${it.summary}`,
      `Why it matters: ${s.whyItMatters}`,
      `Practical takeaway: ${s.practicalTakeaway}`,
      ...(s.terms.length ? [`Terms: ${s.terms.map((t) => `${t.term} = ${t.explanation}`).join("; ")}`] : []),
      ...(s.relatedIds.length ? [`Related links: ${s.relatedIds.map((id) => `${e.references[id]!.url} (${e.references[id]!.sourceName})`).join(", ")}`] : []),
      ...figureLines([it.url, ...s.relatedIds.map((id) => e.references[id]!.url)], figures),
      "",
    );
  }
  const dd = e.references[e.selection.deepDive.id];
  if (dd) {
    lines.push(`DEEP DIVE (preferred paper to explain) id=${dd.id}: ${dd.title} — ${dd.url}`, `Why: ${e.selection.deepDive.reason}`);
    if (!e.selection.stories.some((s) => s.id === dd.id)) lines.push(...figureLines([dd.url], figures));
  }
  return lines.join("\n");
}

/** Numbered reference list in the order the episode uses them. */
export function referenceList(e: EditorialResult) {
  const ids: string[] = [];
  for (const s of e.selection.stories) for (const id of [s.id, ...s.relatedIds]) if (!ids.includes(id)) ids.push(id);
  if (!ids.includes(e.selection.deepDive.id) && e.references[e.selection.deepDive.id]) ids.push(e.selection.deepDive.id);
  return ids.map((id, i) => ({ n: i + 1, title: e.references[id]!.title, source: e.references[id]!.sourceName, url: e.references[id]!.url }));
}

/** Hard rules: a draft that breaks one gets a revision. */
export function checkDraft(d: ScriptDraft, e: EditorialResult, minWords: number, maxWords: number): string[] {
  const problems: string[] = [];
  const words = d.segments.reduce((n, s) => n + countWords(s.narration), 0);
  if (words < minWords || words > maxWords) problems.push(`narration is ${words} words; it must be ${minWords}-${maxWords}`);
  const covered = new Set(d.segments.flatMap((s) => s.storyIds));
  const missing = e.selection.stories.filter((s) => !covered.has(s.id)).map((s) => s.headline);
  if (missing.length) problems.push(`missing stories: ${missing.join("; ")}`);
  const types = d.segments.map((s) => s.type);
  if (types[0] !== "cold-open") problems.push("first segment must be the cold-open");
  if (types[1] !== "intro") problems.push("second segment must be the intro");
  if (types.at(-1) !== "outro") problems.push("last segment must be the outro");
  const count = (t: string) => types.filter((x) => x === t).length;
  if (count("paper") !== 1) problems.push(`there must be exactly one paper segment (found ${count("paper")})`);
  if (count("quick-hits") > 1) problems.push("there must be at most one quick-hits segment");
  if (d.segments.some((s) => s.type !== "intro" && s.type !== "outro" && s.type !== "cold-open" && s.beats.length === 0)) {
    problems.push("every story, brief, quick-hits and paper segment needs beats");
  }
  return problems;
}

/** Tone and cue problems worth one revision (a few small ones are tolerated). */
export function softProblems(d: ScriptDraft): string[] {
  const tone = checkTone(d).issues;
  const cues = checkCues(d);
  const variety = checkVariety(d);
  const hype = tone.filter((t) => t.startsWith("hype"));
  return hype.length || tone.length >= 3 || cues.length >= 4 || variety.length >= 2 ? [...tone, ...cues, ...variety] : [];
}

/** Keep only beats the renderer can use; return what was dropped. */
export function cleanBeats(beats: Beat[], refs: string[], narration: string, evidence = narration, intro = false): { beats: Beat[]; dropped: string[] } {
  const dropped: string[] = [];
  const cueOk = new Set(checkCues({ title: "", segments: [{ type: "story", storyIds: [], heading: "", narration, beats, terms: [], references: [] }] }).map((p) => p.match(/cue "(.*)" is not/)?.[1]));
  const kept = beats.filter((b) => {
    const needsSource = ["source-page", "headline", "quote", "post", "clipping"].includes(b.kind);
    const c = b.concept;
    const unsure = ungroundedNumbers(b, evidence);
    const bad =
      cueOk.has(b.cue) ? "cue not in narration" :
      b.kind === "clipping" && !intro ? "clipping beats belong in the intro" :
      needsSource && (!b.sourceUrl || !refs.includes(b.sourceUrl)) ? "source not in the segment's references" :
      b.kind === "graph" && !b.nodes?.length && !b.edges?.length && !b.focus ? "empty graph beat" :
      (b.kind === "stat" || b.kind === "compare") && !b.stats?.length ? "no stats" :
      b.kind === "quote" && !b.quote ? "no quote" :
      b.kind === "terminal" && !b.code?.lines.length ? "no code" :
      // Code can't be checked against the sources automatically, and a wrong
      // command on screen is worse than none: off until a reviewer step exists.
      b.kind === "terminal" ? "terminal beats are off (code can't be verified)" :
      b.kind === "term" && !b.term ? "no term" :
      b.kind === "post" && !b.quote ? "no post text" :
      b.kind === "kinetic" && !b.lines?.length ? "no lines" :
      b.kind === "before-after" && !(b.before?.steps.length && b.after?.steps.length) ? "missing a side" :
      b.kind === "flow" && (b.nodes?.length ?? 0) < 2 ? "flow needs 2+ nodes" :
      b.kind === "bars" && (b.bars?.length ?? 0) < 2 ? "bars need 2+ values" :
      b.kind === "timeline" && (b.events?.length ?? 0) < 2 ? "timeline needs 2+ events" :
      b.kind === "model-card" && !(b.title && b.rows?.length) ? "model card needs a name and rows" :
      b.kind === "stack" && (b.layers?.length ?? 0) < 2 ? "stack needs 2+ layers" :
      b.kind === "clash" && !(b.left && b.right) ? "clash needs two entities" :
      b.kind === "concept" && !c ? "no concept" :
      c?.name === "cache-ttl" && !(c.a && c.b) ? "cache-ttl needs two timers" :
      c?.name === "zero-etl" && !(c.from && c.to) ? "zero-etl needs from and to" :
      c?.name === "engine-swap" && !(c.service && c.oldEngine && c.newEngine) ? "engine-swap needs service and engines" :
      b.kind === "embedding" && (b.embedding?.labels.length ?? 0) < 3 ? "embedding needs 3+ cluster labels" :
      b.kind === "embedding" && !b.embedding?.query ? "embedding needs a query" :
      b.kind === "figure" && !(b.figure?.paper && b.figure.label) ? "figure needs a paper and a label" :
      // Numbers on screen must be ones the narrator says or the sources state.
      unsure.length ? `numbers not in the narration or sources: ${unsure.join(", ")}` : "";
    if (bad) dropped.push(`${b.kind} "${b.cue}": ${bad}`);
    return !bad;
  });
  return { beats: kept, dropped };
}

/**
 * Fill figure beats from the licence-checked figure sets (src, credit,
 * aspect) and drop any that name a figure we may not show. `used` counts
 * figures across the episode (MAX_FIGURES).
 */
export function attachFigures(beats: Beat[], figures: Record<string, PaperFigureSet>, used = { n: 0 }): { beats: Beat[]; dropped: string[] } {
  const dropped: string[] = [];
  const norm = (s: string) => s.toLowerCase().replace(/^fig(?:ure)?\.?\s*/, "figure ").trim();
  const out = beats.flatMap((b) => {
    if (b.kind !== "figure") return [b];
    const id = arxivIdFromUrl(`arxiv.org/abs/${b.figure!.paper.replace(/^arxiv:/i, "")}`) ?? b.figure!.paper;
    const f = figures[id]?.figures.find((x) => norm(x.label) === norm(b.figure!.label));
    const bad = !f ? "not a figure we may show" : used.n >= MAX_FIGURES ? `more than ${MAX_FIGURES} figures` : "";
    if (bad) {
      dropped.push(`figure "${b.cue}": ${bad}`);
      return [];
    }
    used.n++;
    return [{ ...b, figure: { paper: id, label: f!.label, src: f!.src, credit: f!.credit, unmodified: f!.unmodified, ...(f!.aspect ? { aspect: f!.aspect } : {}) } }];
  });
  return { beats: out, dropped };
}

export async function writeScript(opts: ScriptOptions): Promise<Script> {
  const { llm, editorial } = opts;
  const log = opts.log ?? (() => {});
  const wpm = opts.wordsPerMinute ?? DEFAULT_WPM;
  const budget = wordBudget(wpm);
  const minWords = opts.minWords ?? budget.min;
  const maxWords = opts.maxWords ?? budget.max;
  const system = SCRIPT_SYSTEM.replace("{MIN_WORDS}", String(minWords)).replace("{MAX_WORDS}", String(maxWords)).replace("{WPM}", String(wpm));
  const figures = opts.figures ?? {};
  const plan = planText(editorial, figures);

  log("Writing the script…");
  let draft = await llm.json({
    label: "script",
    system,
    tools: ["WebFetch"],
    effort: "high",
    schema: ScriptDraft,
    prompt: `Editor's plan:\n\n${plan}`,
  });

  // One revision at most, only when the draft breaks a hard rule or the tone
  // check finds real problems (saves usage).
  let problems = [...checkDraft(draft, editorial, minWords, maxWords), ...softProblems(draft)];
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
  const tone = checkTone(draft);

  // Segments may only cite URLs from the editorial (traceable references).
  const known = new Set(Object.values(editorial.references).map((r) => r.url));
  const warnings = [...problems];
  const figuresUsed = { n: 0 };
  const cleaned = draft.segments.map((s) => {
    const unknown = s.references.filter((u) => !known.has(u));
    if (unknown.length) warnings.push(`"${s.heading}" cited URLs outside the plan (removed): ${unknown.join(", ")}`);
    const refs = s.references.filter((u) => known.has(u));
    for (const id of s.storyIds) {
      const url = editorial.references[id]?.url;
      if (url && !refs.includes(url)) refs.push(url);
    }
    // The intro's clippings may point at any story; other beats at their own sources.
    const evidence = [s.narration, ...refs.map((u) => { const r = Object.values(editorial.references).find((x) => x.url === u); return r ? `${r.title} ${r.summary}` : ""; })].join("\n");
    const clean = cleanBeats(s.beats, s.type === "intro" ? [...known] : refs, s.narration, evidence, s.type === "intro");
    const withFigures = attachFigures(clean.beats, figures, figuresUsed);
    const beats = withFigures.beats;
    const dropped = [...clean.dropped, ...withFigures.dropped];
    if (dropped.length) warnings.push(`"${s.heading}" dropped beats: ${dropped.join("; ")}`);
    const nodes = new Set(beats.flatMap((b) => b.nodes ?? []).map((n) => n.id));
    if (nodes.size > 6) warnings.push(`"${s.heading}" diagram has ${nodes.size} nodes (max 6)`);
    const words = countWords(s.narration);
    return { ...s, beats, references: refs, words, estimatedSeconds: Math.round((words / wpm) * 60) };
  });
  const capped = capEmphasis(cleaned);
  if (capped.dropped.length) warnings.push(`emphasis trimmed: ${capped.dropped.join("; ")}`);
  const segments = capped.segments;
  const totalWords = segments.reduce((n, s) => n + s.words, 0);

  return Script.parse({
    version: 2,
    title: draft.title,
    ...(draft.packaging ? { packaging: draft.packaging } : {}),
    week: editorial.week,
    generatedAt: new Date().toISOString(),
    model: llm.model ?? "unknown",
    wordsPerMinute: wpm,
    segments,
    totalWords,
    estimatedSeconds: Math.round((totalWords / wpm) * 60),
    references: referenceList(editorial),
    tone,
    warnings: [...warnings, ...tone.issues.map((i) => `tone: ${i}`)],
  });
}
