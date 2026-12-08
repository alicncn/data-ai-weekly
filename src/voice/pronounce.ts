import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import type { TimedWord } from "./types.js";

/**
 * Pronunciation sheet: the voice gets names spelled as they are said, while
 * subtitles and the video keep the real spelling. Word times that come back
 * from the TTS engine (for the spoken text) are mapped back onto the original
 * words. Idea adapted from Odysseus say.mjs (MIT, see CREDITS.md).
 */

export type Lexicon = { name: string; say: string; words: string[] }[];

const File = z.object({ pronunciations: z.record(z.string(), z.string()).nullish() });

export function makeLexicon(map: Record<string, string>): Lexicon {
  return Object.entries(map)
    .filter(([k, v]) => k.trim() && v.trim())
    .map(([name, say]) => ({ name: name.trim(), say: say.trim(), words: name.trim().split(/\s+/) }))
    .sort((a, b) => b.words.length - a.words.length || b.name.length - a.name.length);
}

export function loadLexicon(file = "config/pronunciations.yaml"): Lexicon {
  if (!existsSync(file)) return [];
  return makeLexicon(File.parse(parse(readFileSync(file, "utf8")) ?? {}).pronunciations ?? {});
}

const LEAD = /^[("'“‘[]+/;
const TRAIL = /(?:['’]s)?[.,!?;:)"'”’\]]*$/;
const split = (tok: string) => {
  const lead = tok.match(LEAD)?.[0] ?? "";
  const rest = tok.slice(lead.length);
  const trail = rest.match(TRAIL)?.[0] ?? "";
  return { lead, core: rest.slice(0, rest.length - trail.length), trail };
};

export interface SpokenPlan {
  /** Original words (whitespace tokens) of the narration. */
  words: string[];
  /** Text to send to the voice. */
  spoken: string;
  /** For each spoken token, the original word index it says. */
  origin: number[];
  /** Names that were replaced, in order. */
  changed: string[];
}

export function toSpoken(text: string, lex: Lexicon): SpokenPlan {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  const origin: number[] = [];
  const changed: string[] = [];
  for (let i = 0; i < words.length; ) {
    let hit: { k: number; tokens: string[]; name: string } | undefined;
    for (const e of lex) {
      const k = e.words.length;
      if (i + k > words.length) continue;
      const first = split(words[i]!), last = split(words[i + k - 1]!);
      if (k === 1) {
        const core = first.core;
        if (core === e.name) hit = { k, tokens: [first.lead + e.say + first.trail], name: e.name };
        else if (core.startsWith(e.name + "-")) hit = { k, tokens: [first.lead + e.say + core.slice(e.name.length) + first.trail], name: e.name };
      } else {
        const mid = words.slice(i + 1, i + k - 1);
        const ok = first.core === e.words[0] && !first.trail && last.core === e.words[k - 1] && !last.lead && mid.every((w, j) => w === e.words[j + 1]);
        if (ok) hit = { k, tokens: [first.lead + e.say + last.trail], name: e.name };
      }
      if (hit) break;
    }
    if (hit) {
      const toks = hit.tokens.join(" ").split(/\s+/);
      for (const [j, t] of toks.entries()) {
        out.push(t);
        // Spread the spoken tokens over the original words they replace.
        origin.push(i + Math.min(hit.k - 1, Math.floor((j * hit.k) / toks.length)));
      }
      changed.push(hit.name);
      i += hit.k;
    } else {
      out.push(words[i]!);
      origin.push(i);
      i++;
    }
  }
  return { words, spoken: out.join(" "), origin, changed };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Map word times for the spoken text back onto the original words.
 * Exact when the engine's words spell the same letters as the spoken text
 * (however it splits them); otherwise by relative position in the text.
 */
export function restoreWordTimes(plan: SpokenPlan, timed: TimedWord[]): TimedWord[] {
  if (!plan.changed.length) return timed;
  if (!timed.length) return [];
  const spokenTokens = plan.spoken.split(" ");
  // Character streams: which spoken token each letter belongs to, and when each engine letter is said.
  const sChars: number[] = [];
  spokenTokens.forEach((t, i) => { for (let c = 0; c < norm(t).length; c++) sChars.push(i); });
  const tChars: { start: number; end: number }[] = [];
  for (const w of timed) {
    const n = norm(w.text).length;
    for (let c = 0; c < n; c++) {
      const a = w.start + ((w.end - w.start) * c) / n, b = w.start + ((w.end - w.start) * (c + 1)) / n;
      tChars.push({ start: a, end: b });
    }
  }
  const exact = norm(plan.spoken) === norm(timed.map((w) => w.text).join(""));
  const at = (sIdx: number) => {
    if (!tChars.length) return { start: timed[0]!.start, end: timed.at(-1)!.end };
    const j = exact ? sIdx : Math.min(tChars.length - 1, Math.floor(((sIdx + 0.5) / Math.max(1, sChars.length)) * tChars.length));
    return tChars[j]!;
  };
  const range = new Map<number, { start: number; end: number }>();
  sChars.forEach((tok, c) => {
    const word = plan.origin[tok]!;
    const t = at(c);
    const r = range.get(word);
    range.set(word, r ? { start: Math.min(r.start, t.start), end: Math.max(r.end, t.end) } : { ...t });
  });
  const out: TimedWord[] = [];
  let prev = timed[0]!.start;
  plan.words.forEach((text, i) => {
    const r = range.get(i) ?? { start: prev, end: prev };
    out.push({ text, start: round(r.start), end: round(Math.max(r.end, r.start)) });
    prev = r.end;
  });
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Words the voice may say wrong and the sheet does not cover: mixed case
 * (DuckDB, vLLM), letters with digits (Qwen3, GPT-5), or short all-caps
 * acronyms. A starting point for listening, not a verdict.
 */
export function unlistedNames(text: string, lex: Lexicon): string[] {
  const known = new Set(lex.map((e) => e.name));
  const found = new Set<string>();
  for (const tok of text.split(/\s+/)) {
    const core = split(tok).core;
    if (!core || known.has(core) || [...known].some((k) => core.startsWith(k + "-"))) continue;
    const mixed = /\p{Ll}\p{Lu}/u.test(core) || /^\p{Ll}+\p{Lu}/u.test(core);
    const digits = /\p{L}/u.test(core) && /\d/.test(core) && !/^\d+(st|nd|rd|th|s|x|k|m|b|%)?$/i.test(core);
    const acronym = /^\p{Lu}{2,6}s?$/u.test(core) && !COMMON_ACRONYMS.has(core.replace(/s$/, ""));
    if (mixed || digits || acronym) found.add(core);
  }
  return [...found];
}

/** Acronyms a voice reads letter by letter without help. */
const COMMON_ACRONYMS = new Set(["AI", "AWS", "API", "CPU", "GPU", "US", "UK", "EU", "CEO", "CTO", "OK", "TV", "PDF", "URL", "LLM", "ML", "IT", "PR", "Q", "ID"]);
