import type { Beat, ScriptDraft } from "./schema.js";

/**
 * Visual variety rules, checked in code like the tone rules:
 * - the same kind at most twice in a row,
 * - graphs at most a third of an episode's visuals,
 * - each main story uses at least 4 kinds, one of them an animated explainer,
 * - stories don't all open the same way.
 */

/** Kinds that animate an idea rather than show a page or a card. */
export const EXPLAINERS: readonly Beat["kind"][] = ["concept", "flow", "before-after", "clash", "bars", "timeline", "stack", "model-card", "graph"];

const main = (beats: Beat[]) => beats.filter((b) => b.kind !== "term" && b.kind !== "clipping");

export function checkVariety(d: ScriptDraft): string[] {
  const issues: string[] = [];
  const all = d.segments.flatMap((s) => main(s.beats));
  for (const s of d.segments) {
    const bs = main(s.beats);
    for (let i = 2; i < bs.length; i++) {
      if (bs[i]!.kind === bs[i - 1]!.kind && bs[i]!.kind === bs[i - 2]!.kind) {
        issues.push(`"${s.heading}": ${bs[i]!.kind} three times in a row`);
        break;
      }
    }
    if (s.type === "story") {
      const kinds = new Set(bs.map((b) => b.kind));
      if (kinds.size < 4) issues.push(`"${s.heading}": only ${kinds.size} kinds of visuals (use at least 4)`);
      if (!bs.some((b) => b.kind !== "graph" && EXPLAINERS.includes(b.kind))) issues.push(`"${s.heading}": no animated explainer (concept, flow, before-after, clash, bars, timeline, stack or model-card)`);
    }
  }
  const graphs = all.filter((b) => b.kind === "graph").length;
  if (all.length && graphs > all.length / 3) issues.push(`graph beats are ${graphs} of ${all.length} visuals (max a third)`);
  const openers = d.segments.filter((s) => s.type === "story").map((s) => main(s.beats)[0]?.kind).filter(Boolean);
  if (openers.length >= 3 && new Set(openers).size === 1) issues.push(`every story opens with ${openers[0]}`);
  return issues;
}

/** Numbers a beat puts on screen as facts (not layout counts like "8 experts"). */
export function shownNumbers(b: Beat): string[] {
  const texts: string[] = [];
  for (const x of b.bars ?? []) texts.push(String(x.value));
  for (const x of b.stats ?? []) texts.push(String(x.value));
  for (const l of b.lines ?? []) texts.push(l.text);
  for (const r of b.rows ?? []) texts.push(r.v);
  const c = b.concept;
  if (c) {
    texts.push(c.total ?? "", c.activeLabel ?? "", c.stat ?? "", c.gain ?? "", c.caption ?? "");
    if (c.a) texts.push(String(c.a.minutes));
    if (c.b) texts.push(String(c.b.minutes));
  }
  return texts.flatMap((t) => t.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));
}

const NUMBER_WORDS: Record<string, string> = { zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", twelve: "12", fifteen: "15", twenty: "20", thirty: "30", fifty: "50", hundred: "100" };

/** All numbers in a text, digits or simple number words ("two times" → 2). */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.match(/\d+(?:[.,]\d+)?/g) ?? []) {
    const n = m.replace(/,(?=\d{3})/g, "").replace(",", ".");
    out.add(n);
    out.add(String(Number(n)));
  }
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) if (NUMBER_WORDS[w]) out.add(NUMBER_WORDS[w]!);
  return out;
}

/** Numbers a beat shows that appear neither in the narration nor in its sources. */
export function ungroundedNumbers(b: Beat, evidence: string): string[] {
  const known = numbersIn(evidence);
  return shownNumbers(b).filter((n) => !known.has(n) && !known.has(String(Number(n))));
}
