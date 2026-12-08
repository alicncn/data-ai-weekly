import type { Script } from "./schema.js";

import type { Beat } from "./schema.js";

/** One line describing what a beat shows. */
export function beatSummary(b: Beat): string {
  switch (b.kind) {
    case "source-page":
    case "headline":
      return [b.title, b.highlight && `highlight "${b.highlight}"`, b.sourceUrl].filter(Boolean).join(" · ");
    case "quote":
      return `"${b.quote?.text}" (${b.quote?.speaker})`;
    case "graph": {
      const nodes = (b.nodes ?? []).map((n) => `${n.label}${n.entity ? ` [${n.entity}]` : ""}${n.value ? ` = ${n.value}` : ""}`);
      const edges = (b.edges ?? []).map((e) => `${e.from}→${e.to}${e.state && e.state !== "normal" ? ` (${e.state})` : ""}`);
      return [nodes.length && `+ ${nodes.join(", ")}`, edges.length && edges.join(", "), b.focus && `focus ${b.focus}`].filter(Boolean).join(" · ");
    }
    case "stat":
    case "compare":
      return (b.stats ?? []).map((x) => `${x.entity ? `${x.entity}: ` : ""}${x.label} ${x.prefix ?? ""}${x.value}${x.suffix ?? ""}${x.note ? ` (${x.note})` : ""}`).join(" · ");
    case "terminal":
      return `${b.code?.title}: ${b.code?.lines.join(" ⏎ ")}`;
    case "term":
      return `${b.term?.term}: ${b.term?.explanation}`;
    case "clipping":
      return `clipping ${b.sourceUrl}`;
    case "kinetic":
      return (b.lines ?? []).map((l) => (l.accent ? `**${l.text}**` : l.text)).join(" / ");
    case "before-after":
      return `before "${b.before?.title}": ${b.before?.steps.join(", ")} → after "${b.after?.title}": ${b.after?.steps.join(", ")}`;
    case "flow":
      return [(b.nodes ?? []).map((n) => n.entity ?? n.label).join(" → "), b.title].filter(Boolean).join(" · ");
    case "bars":
      return [b.title, ...(b.bars ?? []).map((x) => `${x.label} ${x.value}${b.unit ?? ""}${x.highlight ? " ★" : ""}`)].filter(Boolean).join(" · ");
    case "timeline":
      return [b.title, ...(b.events ?? []).map((x) => `${x.date} ${x.label}`)].filter(Boolean).join(" · ");
    case "model-card":
      return [b.title, b.tag, ...(b.rows ?? []).map((r) => `${r.k}: ${r.v}`)].filter(Boolean).join(" · ");
    case "stack":
      return [b.title, (b.layers ?? []).map((l) => l.label).join(" / "), b.focus && `focus ${b.focus}`].filter(Boolean).join(" · ");
    case "post":
      return `"${b.quote?.text}" (${b.quote?.speaker})${b.highlight ? ` highlight "${b.highlight}"` : ""}`;
    case "clash":
      return `${b.left} ${b.mode === "vs" ? "vs" : "+"} ${b.right}${b.title ? ` · ${b.title}` : ""}`;
    case "embedding":
      return `clusters ${(b.embedding?.labels ?? []).join(", ")} · query "${b.embedding?.query}"`;
    case "figure":
      return [b.figure?.credit ?? `${b.figure?.label} of arXiv:${b.figure?.paper}`, b.title].filter(Boolean).join(" · ");
    case "concept": {
      const { name, caption, ...rest } = b.concept ?? { name: "?" };
      return `${name}${caption ? ` "${caption}"` : ""} ${JSON.stringify(rest)}`;
    }
  }
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Readable script for review: narration, on-screen text, timing, references. */
export function renderScript(s: Script): string {
  const refNo = new Map(s.references.map((r) => [r.url, r.n]));
  const out = [`# ${s.title}`, "", `${s.week} · ${s.totalWords} words · ~${mmss(s.estimatedSeconds)} at ${s.wordsPerMinute} wpm`, ""];
  out.push(`Tone: average sentence ${s.tone.avgSentenceWords} words${s.tone.issues.length ? ` · ${s.tone.issues.length} issue(s)` : " · no issues"}`, "");
  if (s.warnings.length) out.push("> **Check:** " + s.warnings.join(" · "), "");
  let t = 0;
  for (const seg of s.segments) {
    const refs = seg.references.map((u) => `[${refNo.get(u) ?? "?"}]`).join(" ");
    out.push(`## ${mmss(t)} · ${seg.heading} ${refs}`.trimEnd(), "", seg.narration, "");
    if (seg.beats.length) out.push("*Screen:*", "", ...seg.beats.map((b) => `- \`${b.kind}\` at "${b.cue}": ${beatSummary(b)}`), "");
    if (seg.terms.length) out.push(...seg.terms.map((x) => `- **${x.term}**: ${x.explanation}`), "");
    t += seg.estimatedSeconds;
  }
  out.push("## References", "", ...s.references.map((r) => `${r.n}. [${r.title}](${r.url}) (${r.source})`), "");
  return out.join("\n");
}
