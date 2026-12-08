import type { ScriptDraft } from "./schema.js";

/**
 * Cheap, local checks for the episode's voice (no Claude calls). They catch
 * the "lecture" patterns of the first episode: long sentences, inline
 * dictionary definitions, the same stock phrases in every story, and hype.
 */

export const HYPE_WORDS = [
  "game-changer", "game changer", "game-changing", "revolutionary", "revolutionize", "groundbreaking",
  "mind-blowing", "insane", "unprecedented", "paradigm shift", "disrupt", "next-level", "jaw-dropping",
];

/** Stock phrases that made every story sound the same. */
export const STOCK_PHRASES = ["try this:", "practically:", "on to papers", "next,", "in summary", "in conclusion", "let's dive in", "without further ado"];

export const LIMITS = {
  avgSentenceWords: 15,
  maxSentenceWords: 30,
  /** Inline "X is a/an … that …" definitions allowed per segment. */
  definitionsPerSegment: 1,
  /** A stock phrase may appear at most this many times in the episode. */
  stockPhraseUses: 1,
};

export const sentences = (text: string) =>
  text
    .replace(/\b(e\.g|i\.e|vs|Dr|Mr|Ms)\./gi, "$1")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;

/** "DuckDB is an open-source analytical database that runs…" */
const DEFINITION = /\b[A-Z][\w.-]*(?:\s+[A-Z][\w.-]*)*\s+(?:is|are)\s+(?:a|an)\s+[^.?!]{3,80}?\b(?:that|which|where|used|known)\b/;

export interface ToneReport {
  avgSentenceWords: number;
  issues: string[];
}

export function checkTone(d: ScriptDraft): ToneReport {
  const issues: string[] = [];
  const all = d.segments.flatMap((s) => sentences(s.narration));
  const avg = all.length ? all.reduce((n, s) => n + wordCount(s), 0) / all.length : 0;
  if (avg > LIMITS.avgSentenceWords) issues.push(`average sentence is ${avg.toFixed(1)} words; keep it under ${LIMITS.avgSentenceWords}`);

  const lower = d.segments.map((s) => s.narration.toLowerCase()).join("\n");
  for (const w of HYPE_WORDS) if (lower.includes(w)) issues.push(`hype word "${w}"`);
  for (const p of STOCK_PHRASES) {
    const n = lower.split(p).length - 1;
    if (n > LIMITS.stockPhraseUses) issues.push(`stock phrase "${p}" used ${n} times`);
  }

  for (const seg of d.segments) {
    const long = sentences(seg.narration).filter((s) => wordCount(s) > LIMITS.maxSentenceWords);
    if (long.length) issues.push(`"${seg.heading}": ${long.length} sentence(s) over ${LIMITS.maxSentenceWords} words`);
    const defs = sentences(seg.narration).filter((s) => DEFINITION.test(s));
    if (defs.length > LIMITS.definitionsPerSegment) {
      issues.push(`"${seg.heading}": ${defs.length} dictionary-style definitions; move them to on-screen terms`);
    }
    if ((seg.type === "story" || seg.type === "paper") && !/\byou(r|'re|'ll)?\b/i.test(seg.narration)) {
      issues.push(`"${seg.heading}": never talks to the viewer ("you")`);
    }
  }

  // Openings: three or more segments starting with the same word read as a template.
  const openers = new Map<string, number>();
  for (const seg of d.segments) {
    const first = (seg.narration.match(/^\W*(\w+)/)?.[1] ?? "").toLowerCase();
    if (first) openers.set(first, (openers.get(first) ?? 0) + 1);
  }
  for (const [w, n] of openers) if (n >= 3) issues.push(`${n} segments open with "${w}"`);

  return { avgSentenceWords: Math.round(avg * 10) / 10, issues };
}

/** Beat cues must be words from the narration, in order, so they can be timed. */
export function checkCues(d: ScriptDraft): string[] {
  const problems: string[] = [];
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  for (const seg of d.segments) {
    const text = norm(seg.narration);
    let from = 0;
    for (const b of seg.beats) {
      const cue = norm(b.cue);
      const at = cue ? text.indexOf(cue, from) : -1;
      if (at < 0) {
        problems.push(`"${seg.heading}": cue "${b.cue}" is not in the narration (in order)`);
        continue;
      }
      from = at + cue.length;
    }
  }
  return problems;
}
