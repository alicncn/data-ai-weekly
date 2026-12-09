import type { Packaging, Script } from "../script/schema.js";

/**
 * The YouTube package: title, description and thumbnail text, with checks.
 * Ideas adapted from Odysseus publish.mjs, thumb.mjs and its publishing guide
 * (MIT, see CREDITS.md).
 */

export const PACKAGE_RULES = {
  titleMax: 100,
  titleSoft: 70,
  descriptionMax: 5000,
  thumbLinesMax: 3,
  thumbWordsMax: 6,
  thumbLineChars: 18,
  minChapters: 3,
  chapterMinSeconds: 10,
} as const;

const HYPE = /\b(shocking|insane|crazy|unbelievable|mind[- ]?blowing|game[- ]?changer|you won'?t believe|destroys?|killer|secret|must[- ]see)\b/i;

export function checkTitle(title: string): string[] {
  const out: string[] = [];
  if (!title.trim()) out.push("title is empty");
  if (title.length > PACKAGE_RULES.titleMax) out.push(`title is ${title.length} characters (YouTube max ${PACKAGE_RULES.titleMax})`);
  else if (title.length > PACKAGE_RULES.titleSoft) out.push(`title is ${title.length} characters; over ${PACKAGE_RULES.titleSoft} gets cut on most screens`);
  if (HYPE.test(title)) out.push(`title uses a hype word ("${title.match(HYPE)![0]}")`);
  const shouty = title.split(/\s+/).filter((w) => /^[A-Z]{5,}[!?.,:]*$/.test(w));
  if (shouty.length) out.push(`title has all-caps words: ${shouty.join(", ")}`);
  if (/[!?]{2,}/.test(title)) out.push("title has repeated ! or ?");
  if (/[<>]/.test(title)) out.push("title has < or >, which YouTube does not allow");
  return out;
}

export interface ThumbText { lines: { text: string; accent?: boolean }[]; entities: string[] }

export function checkThumbText(t: ThumbText): string[] {
  const r = PACKAGE_RULES;
  const out: string[] = [];
  if (!t.lines.length || t.lines.length > r.thumbLinesMax) out.push(`thumbnail has ${t.lines.length} lines (1-${r.thumbLinesMax})`);
  const words = t.lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  if (words > r.thumbWordsMax) out.push(`thumbnail has ${words} words (max ${r.thumbWordsMax}); it must read on a phone`);
  for (const l of t.lines) if (l.text.length > r.thumbLineChars) out.push(`thumbnail line "${l.text}" is ${l.text.length} characters (max ${r.thumbLineChars})`);
  if (t.lines.filter((l) => l.accent).length !== 1) out.push("thumbnail needs exactly one accent line");
  return out;
}

/** Choose the title: the script's own when it is one of the honest options, else the best honest one. */
export function chooseTitle(script: { title: string; packaging?: Packaging }): string {
  const opts = script.packaging?.titles ?? [];
  const honest = opts.filter((o) => o.honesty >= 4 && !checkTitle(o.title).some((p) => !p.includes("cut on")));
  if (!honest.length || honest.some((o) => o.title === script.title)) return script.title;
  return [...honest].sort((a, b) => b.honesty + b.clarity + b.curiosity - (a.honesty + a.clarity + a.curiosity))[0]!.title;
}

/** Thumbnail text from the script, or made from the title for older scripts. */
export function thumbText(script: Script): ThumbText {
  const t = script.packaging?.thumbnail;
  if (t?.lines.length) {
    const lines = t.lines.slice(0, PACKAGE_RULES.thumbLinesMax);
    if (!lines.some((l) => l.accent)) lines[lines.length - 1] = { ...lines.at(-1)!, accent: true };
    return { lines, entities: t.entities.slice(0, 2) };
  }
  // Fallback: the title's first clause, filled into short lines; the last one accented.
  const words = script.title.replace(/[:|–—,;].*$/, "").split(/\s+/).filter(Boolean).slice(0, PACKAGE_RULES.thumbWordsMax);
  const texts: string[] = [];
  for (const w of words) {
    const cur = texts.at(-1);
    if (cur !== undefined && `${cur} ${w}`.length <= PACKAGE_RULES.thumbLineChars) texts[texts.length - 1] = `${cur} ${w}`;
    else if (texts.length < PACKAGE_RULES.thumbLinesMax && w.length <= PACKAGE_RULES.thumbLineChars) texts.push(w);
    else break;
  }
  const lines = texts.map((text, i) => (i === texts.length - 1 ? { text, accent: true } : { text }));
  const story = script.segments.find((s) => s.type === "story");
  const entities = [...new Set((story?.beats ?? []).flatMap((b) => [b.entity, b.left, b.right, ...(b.nodes ?? []).map((n) => n.entity)]).filter((x): x is string => !!x))].slice(0, 2);
  return { lines, entities };
}

export interface Chapter { seconds: number; label: string }

/** YouTube chapters from the video plan: the first at 0:00, each at least 10 s long. */
export function chapterList(plans: { from: number; type: string; heading: string }[], fps: number): Chapter[] {
  const out: Chapter[] = [];
  let last = -PACKAGE_RULES.chapterMinSeconds;
  for (const p of plans) {
    const sec = Math.floor(p.from / fps);
    if (out.length && sec - last < PACKAGE_RULES.chapterMinSeconds) continue;
    out.push({ seconds: out.length ? sec : 0, label: p.type === "cold-open" ? "Cold open" : p.heading });
    last = sec;
  }
  return out;
}

export function parseChapters(text: string): Chapter[] {
  return text.split("\n").map((l) => l.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})\s+(.+)$/)).filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ seconds: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), label: m[4]!.trim() }));
}

export function checkChapters(ch: Chapter[]): string[] {
  const out: string[] = [];
  if (ch.length < PACKAGE_RULES.minChapters) out.push(`${ch.length} chapters; YouTube needs at least ${PACKAGE_RULES.minChapters}`);
  if (ch.length && ch[0]!.seconds !== 0) out.push("the first chapter must start at 0:00");
  for (let i = 1; i < ch.length; i++) if (ch[i]!.seconds - ch[i - 1]!.seconds < PACKAGE_RULES.chapterMinSeconds) out.push(`chapter "${ch[i - 1]!.label}" is shorter than ${PACKAGE_RULES.chapterMinSeconds} s`);
  return out;
}

const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** The description: a short intro, chapters, the numbered sources and the terms explained. */
export function buildDescription(script: Script, chapters: Chapter[], opts: { dateRange?: string; disclosure?: string; terms?: boolean } = {}): string {
  const stories = script.segments.filter((s) => s.type === "story" || s.type === "paper").map((s) => s.heading);
  const parts: string[] = [];
  parts.push(`${script.title}${opts.dateRange ? ` (${opts.dateRange})` : ""}`);
  if (stories.length) parts.push(`This week: ${stories.join(" · ")}.\nEvery claim in the video is linked to its source below.`);
  if (chapters.length) parts.push(`CHAPTERS\n${chapters.map((c) => `${clock(c.seconds)} ${c.label}`).join("\n")}`);
  if (script.references.length) parts.push(`SOURCES\n${script.references.map((r) => `[${r.n}] ${r.title} (${r.source})\n${r.url}`).join("\n")}`);
  const terms = [...new Map(script.segments.flatMap((s) => s.terms).map((t) => [t.term.toLowerCase(), t])).values()];
  if (terms.length && opts.terms !== false) parts.push(`TERMS\n${terms.map((t) => `${t.term}: ${t.explanation}`).join("\n")}`);
  if (opts.disclosure) parts.push(opts.disclosure);
  // YouTube refuses < and > in descriptions.
  const desc = parts.join("\n\n").replace(/</g, "‹").replace(/>/g, "›") + "\n";
  // Too long: the terms go first (they are on screen anyway).
  if (desc.length > PACKAGE_RULES.descriptionMax && opts.terms !== false) return buildDescription(script, chapters, { ...opts, terms: false });
  return desc;
}

export function checkDescription(desc: string, script: Script): string[] {
  const out: string[] = [];
  if (desc.length > PACKAGE_RULES.descriptionMax) out.push(`description is ${desc.length} characters (YouTube max ${PACKAGE_RULES.descriptionMax})`);
  if (/[<>]/.test(desc)) out.push("description has < or >, which YouTube does not allow");
  const missing = script.references.filter((r) => !desc.includes(r.url));
  if (missing.length) out.push(`${missing.length} source link(s) missing from the description`);
  return out;
}
