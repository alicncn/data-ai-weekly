import type { Beat, ScriptDraft } from "./schema.js";

/**
 * Visual variety rules, checked in code like the tone rules:
 * - the same kind at most twice in a row,
 * - graphs at most a third of an episode's visuals,
 * - each main story uses at least 3 kinds, one of them an animated explainer,
 * - stories don't all open the same way.
 */

/** Kinds that animate an idea rather than show a page or a card. */
export const EXPLAINERS: readonly Beat["kind"][] = ["concept", "flow", "before-after", "clash", "bars", "timeline", "stack", "model-card", "graph", "embedding"];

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
      if (kinds.size < 3) issues.push(`"${s.heading}": only ${kinds.size} kinds of visuals (use at least 3)`);
      if (!bs.some((b) => b.kind !== "graph" && EXPLAINERS.includes(b.kind))) issues.push(`"${s.heading}": no animated explainer (concept, flow, before-after, clash, bars, timeline, stack, model-card or embedding)`);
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

/** How often the loud kinds may appear in one episode (they read as amateur when overused). */
export const CAPS = { kinetic: 2, "before-after": 2, stat: 3 } as const;

/**
 * Trim loud visuals so emphasis stays rare (applied to new scripts and, at
 * render time, to older ones):
 * - kinetic text only for a number, at most CAPS.kinetic per episode;
 * - before-after not where a concept or flow already shows the change, at most CAPS["before-after"];
 * - stat/compare not when another beat of the segment already shows the same numbers,
 *   at most one per segment and CAPS.stat per episode.
 * Returns the trimmed segments and what was dropped.
 */
export function capEmphasis<S extends { heading: string; beats: Beat[] }>(segments: S[]): { segments: S[]; dropped: string[] } {
  const dropped: string[] = [];
  let kinetic = 0, ba = 0, stats = 0;
  const out = segments.map((s) => {
    let segStats = 0;
    const beats = s.beats.filter((b, i) => {
      let why = "";
      if (b.kind === "kinetic") {
        if (!(b.lines ?? []).some((l) => /\d/.test(l.text))) why = "kinetic text without a number";
        else if (kinetic >= CAPS.kinetic) why = `more than ${CAPS.kinetic} kinetic beats`;
        else kinetic++;
      } else if (b.kind === "before-after") {
        if (s.beats.some((x) => x.kind === "flow" || x.kind === "concept")) why = "before-after where a concept or flow already shows the change";
        else if (ba >= CAPS["before-after"]) why = `more than ${CAPS["before-after"]} before-after beats`;
        else ba++;
      } else if (b.kind === "stat" || b.kind === "compare") {
        const mine = shownNumbers(b);
        const elsewhere = new Set(s.beats.filter((_, j) => j !== i).flatMap(shownNumbers));
        if (mine.length && mine.every((n) => elsewhere.has(n))) why = "numbers already shown in this segment";
        else if (segStats >= 1) why = "more than one stat card in a segment";
        else if (stats >= CAPS.stat) why = `more than ${CAPS.stat} stat cards`;
        else { segStats++; stats++; }
      }
      if (why) dropped.push(`"${s.heading}" ${b.kind} "${b.cue}": ${why}`);
      return !why;
    });
    return { ...s, beats };
  });
  return { segments: out, dropped };
}
