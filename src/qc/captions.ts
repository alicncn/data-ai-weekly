import type { Cue } from "../voice/srt.js";

/**
 * Subtitle readability check: reading speed, line length, line count and
 * timing. Limits follow common broadcast/streaming style guides.
 * Idea adapted from Odysseus captions.mjs and translate.mjs (MIT, see CREDITS.md).
 */
export const CAPTION_RULES = {
  maxLines: 2,
  maxLineChars: 42,
  /** Characters a second (spaces and line breaks not counted). */
  maxCps: 20,
  minSeconds: 0.7,
  maxSeconds: 7,
} as const;

export interface CaptionIssue {
  cue: number;
  at: number;
  kind: "lines" | "line-length" | "reading-speed" | "too-short" | "too-long" | "overlap" | "empty" | "order";
  message: string;
}

const chars = (text: string) => text.replace(/\s+/g, "").length;
export const cps = (c: Cue) => chars(c.text) / Math.max(0.001, c.end - c.start);

export function checkCaptions(cues: Cue[], rules: Partial<typeof CAPTION_RULES> = {}): CaptionIssue[] {
  const r = { ...CAPTION_RULES, ...rules };
  const out: CaptionIssue[] = [];
  cues.forEach((c, i) => {
    const add = (kind: CaptionIssue["kind"], message: string) => out.push({ cue: i + 1, at: c.start, kind, message });
    const lines = c.text.split("\n");
    const dur = c.end - c.start;
    if (!c.text.trim()) add("empty", "empty cue");
    if (c.end <= c.start) add("order", "ends before it starts");
    if (lines.length > r.maxLines) add("lines", `${lines.length} lines (max ${r.maxLines})`);
    const long = lines.find((l) => l.length > r.maxLineChars);
    if (long) add("line-length", `a line has ${long.length} characters (max ${r.maxLineChars})`);
    if (dur > 0 && cps(c) > r.maxCps) add("reading-speed", `${cps(c).toFixed(1)} characters a second (max ${r.maxCps})`);
    if (dur > 0 && dur < r.minSeconds) add("too-short", `on screen ${dur.toFixed(2)} s (min ${r.minSeconds})`);
    if (dur > r.maxSeconds) add("too-long", `on screen ${dur.toFixed(1)} s (max ${r.maxSeconds})`);
    const next = cues[i + 1];
    if (next && next.start < c.end - 0.001) add("overlap", "overlaps the next cue");
  });
  return out;
}

/** A translation must keep the master's cues and times and leave nothing untranslated. */
export function checkTranslation(master: Cue[], translated: Cue[]): CaptionIssue[] {
  const out: CaptionIssue[] = [];
  if (master.length !== translated.length) {
    out.push({ cue: 0, at: 0, kind: "order", message: `${translated.length} cues, the master has ${master.length}` });
    return out;
  }
  master.forEach((m, i) => {
    const t = translated[i]!;
    if (Math.abs(m.start - t.start) > 0.01 || Math.abs(m.end - t.end) > 0.01) out.push({ cue: i + 1, at: m.start, kind: "order", message: "times differ from the master" });
    const same = m.text.replace(/\s+/g, " ").trim() === t.text.replace(/\s+/g, " ").trim();
    if (same && m.text.split(/\s+/).length > 3) out.push({ cue: i + 1, at: m.start, kind: "empty", message: "looks untranslated" });
  });
  return out;
}
