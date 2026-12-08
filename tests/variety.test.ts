import { describe, expect, it } from "vitest";
import type { Beat, ScriptDraft } from "../src/script/schema.js";
import { cleanBeats } from "../src/script/script.js";
import { checkVariety, numbersIn, ungroundedNumbers } from "../src/script/variety.js";

const story = (heading: string, beats: Beat[]): ScriptDraft["segments"][number] => ({ type: "story", storyIds: [], heading, narration: "x", beats, terms: [], references: [] });
const b = (kind: Beat["kind"], extra: Partial<Beat> = {}): Beat => ({ cue: "x", kind, ...extra });

describe("visual variety", () => {
  it("flags repeats, graph-heavy episodes, thin stories and identical openers", () => {
    const g = b("graph");
    const issues = checkVariety({ title: "", segments: [story("A", [g, g, g, b("stat")]), story("B", [g, b("stat")]), story("C", [g])] });
    expect(issues.some((i) => i.includes("three times in a row"))).toBe(true);
    expect(issues.some((i) => i.includes("max a third"))).toBe(true);
    expect(issues.some((i) => i.includes('"B": only 2 kinds'))).toBe(true);
    expect(issues.some((i) => i.includes('"A": no animated explainer'))).toBe(true);
    expect(issues.some((i) => i.includes("every story opens with graph"))).toBe(true);
  });

  it("passes a varied story", () => {
    const ok = story("A", [b("clash"), b("source-page"), b("concept"), b("stat"), b("graph")]);
    expect(checkVariety({ title: "", segments: [ok] })).toEqual([]);
  });
});

describe("numbers on screen", () => {
  it("reads digits and simple number words", () => {
    expect([...numbersIn("up to two times faster, 1.1 trillion, 6,016 items")]).toEqual(expect.arrayContaining(["2", "1.1", "6016"]));
  });

  it("drops a beat whose numbers aren't in the narration or sources", () => {
    const bars = b("bars", { cue: "the GPU", bars: [{ label: "GPU", value: 5 }, { label: "order", value: 4.6 }] });
    expect(ungroundedNumbers(bars, "moving between the GPU flipped 5 percent; order 4.6")).toEqual([]);
    const made = b("bars", { cue: "the GPU", bars: [{ label: "GPU", value: 7 }, { label: "order", value: 4.6 }] });
    const { beats, dropped } = cleanBeats([made], [], "moving between the GPU flipped 5 percent; order 4.6");
    expect(beats).toEqual([]);
    expect(dropped[0]).toContain("numbers not in the narration or sources: 7");
  });

  it("keeps intro clippings only in the intro", () => {
    const clip = b("clipping", { cue: "the GPU", sourceUrl: "https://a.test/1" });
    expect(cleanBeats([clip], ["https://a.test/1"], "the GPU", "the GPU", true).beats).toHaveLength(1);
    expect(cleanBeats([clip], ["https://a.test/1"], "the GPU").dropped[0]).toContain("belong in the intro");
  });
});

import { capEmphasis } from "../src/script/variety.js";

describe("emphasis limits", () => {
  it("keeps kinetic text for numbers only, and few of it", () => {
    const k = (text: string) => b("kinetic", { lines: [{ text }] });
    const { segments, dropped } = capEmphasis([{ heading: "A", beats: [k("Vendor claims"), k("1.1 trillion"), k("626 GB"), k("55B active")] }]);
    expect(segments[0]!.beats.map((x) => x.lines![0]!.text)).toEqual(["1.1 trillion", "626 GB"]);
    expect(dropped).toHaveLength(2);
  });

  it("drops before-after next to a concept, and stat cards that repeat numbers", () => {
    const seg = { heading: "A", beats: [b("concept", { concept: { name: "moe" } }), b("before-after"), b("model-card", { rows: [{ k: "Total", v: "1.1T" }] }), b("stat", { stats: [{ label: "total", value: 1.1 }] })] };
    expect(capEmphasis([seg]).segments[0]!.beats.map((x) => x.kind)).toEqual(["concept", "model-card"]);
  });
});
