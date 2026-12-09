import type { TimedWord } from "./types.js";

export interface Cue {
  start: number;
  end: number;
  text: string;
}

const MAX_LINE = 42;
const MAX_CUE_SECONDS = 6;

/**
 * Group timed words into subtitle cues: at most two lines of 42 characters,
 * at most 6 seconds, preferring to break after sentence punctuation.
 */
export function wordsToCues(words: TimedWord[]): Cue[] {
  const cues: Cue[] = [];
  let cur: TimedWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    cues.push({ start: cur[0]!.start, end: cur.at(-1)!.end, text: cur.map((w) => w.text).join(" ") });
    cur = [];
  };
  for (const w of words) {
    const text = [...cur.map((x) => x.text), w.text].join(" ");
    if (cur.length && (!fitsTwoLines(text) || w.end - cur[0]!.start > MAX_CUE_SECONDS)) flush();
    cur.push(w);
    const len = cur.map((x) => x.text).join(" ").length;
    if (/[.?!]["')\]]?$/.test(w.text) && len > 20) flush();
  }
  flush();
  return cues.map((c) => ({ ...c, text: wrap(c.text) }));
}

/** Word breaks that give two lines of at most MAX_LINE characters each. */
const splits = (words: string[]) =>
  words.slice(1).map((_, k) => k + 1).filter((i) => words.slice(0, i).join(" ").length <= MAX_LINE && words.slice(i).join(" ").length <= MAX_LINE);

/** True when the text fits on one line, or on two lines of MAX_LINE at a word break. */
export function fitsTwoLines(text: string): boolean {
  return text.length <= MAX_LINE || splits(text.split(" ")).length > 0;
}

/** Split a cue into two balanced lines (each within MAX_LINE when possible) when it is longer than one line. */
export function wrap(text: string): string {
  if (text.length <= MAX_LINE) return text;
  const words = text.split(" ");
  const ok = splits(words);
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    if (ok.length && !ok.includes(i)) continue;
    const a = words.slice(0, i).join(" ").length;
    const b = words.slice(i).join(" ").length;
    if (Math.abs(a - b) < bestDiff) {
      bestDiff = Math.abs(a - b);
      best = i;
    }
  }
  return `${words.slice(0, best).join(" ")}\n${words.slice(best).join(" ")}`;
}

/** Even spread of words over a duration, for engines without timestamps. */
export function estimateWordTimes(text: string, duration: number): TimedWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => w.length + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let t = 0;
  return words.map((w, i) => {
    const d = (weights[i]! / total) * duration;
    const out = { text: w, start: t, end: t + d };
    t += d;
    return out;
  });
}

const stamp = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(sec)},${p(ms % 1000, 3)}`;
};

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");
}

const toSeconds = (t: string) => {
  const m = t.trim().match(/^(\d+):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) throw new Error(`bad SRT time "${t}"`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]!.padEnd(3, "0")) / 1000;
};

/** Parse an SRT file into cues (text keeps its line breaks). */
export function parseSrt(srt: string): Cue[] {
  return srt
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((block) => block.trim().split("\n"))
    .filter((lines) => lines.length >= 2)
    .map((lines) => {
      const i = lines.findIndex((l) => l.includes("-->"));
      if (i < 0) throw new Error(`SRT block without a time line: ${lines.join(" / ")}`);
      const [a, b] = lines[i]!.split("-->");
      return { start: toSeconds(a!), end: toSeconds(b!), text: lines.slice(i + 1).join("\n") };
    });
}
