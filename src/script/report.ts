import type { Script } from "./schema.js";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Readable script for review: narration, on-screen text, timing, references. */
export function renderScript(s: Script): string {
  const refNo = new Map(s.references.map((r) => [r.url, r.n]));
  const out = [`# ${s.title}`, "", `${s.week} · ${s.totalWords} words · ~${mmss(s.estimatedSeconds)} at ${s.wordsPerMinute} wpm`, ""];
  if (s.warnings.length) out.push("> **Check:** " + s.warnings.join(" · "), "");
  let t = 0;
  for (const seg of s.segments) {
    const refs = seg.references.map((u) => `[${refNo.get(u) ?? "?"}]`).join(" ");
    out.push(`## ${mmss(t)} · ${seg.heading} ${refs}`.trimEnd(), "", seg.narration, "");
    if (seg.onScreen.length) out.push(`*On screen:* ${seg.onScreen.join(" · ")}`, "");
    if (seg.terms.length) out.push(...seg.terms.map((x) => `- **${x.term}**: ${x.explanation}`), "");
    t += seg.estimatedSeconds;
  }
  out.push("## References", "", ...s.references.map((r) => `${r.n}. [${r.title}](${r.url}) (${r.source})`), "");
  return out.join("\n");
}
