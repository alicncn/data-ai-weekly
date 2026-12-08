import { describe, expect, it } from "vitest";
import type { Script } from "../src/script/schema.js";
import { findCue, graphState, layoutGraph, normWord, planEpisode } from "../src/video/timeline.js";
import { FPS, LEAD_IN } from "../src/video/model.js";

const seg = (type: Script["segments"][number]["type"], narration: string, beats: Script["segments"][number]["beats"] = []) => ({
  type, storyIds: [], heading: type, narration, beats, terms: [], references: [], words: narration.split(" ").length, estimatedSeconds: 1,
});
const script = {
  version: 2 as const, title: "T", week: "2026-W50", generatedAt: "x", model: "m", wordsPerMinute: 120, totalWords: 0, estimatedSeconds: 0,
  references: [], tone: { avgSentenceWords: 1, issues: [] }, warnings: [],
  segments: [
    seg("intro", "This is Data and AI Weekly.", [{ cue: "This is", kind: "graph", nodes: [{ id: "x", label: "X" }] }]),
    seg("story", "AWS put DuckDB inside Athena. It is twice as fast. DuckDB means in-process.", [
      { cue: "DuckDB inside Athena", kind: "graph", nodes: [{ id: "a", label: "Athena" }, { id: "d", label: "DuckDB", value: "2x" }], edges: [{ from: "d", to: "a" }] },
      { cue: "twice as fast", kind: "stat", stats: [{ label: "speed", value: 2, suffix: "x" }] },
      { cue: "DuckDB means", kind: "term", term: { term: "DuckDB", explanation: "in-process" } },
    ]),
  ],
};
const timing = {
  week: "2026-W50", engine: "t", file: "", duration: 10, gapSeconds: 0.6,
  segments: [
    { index: 1, heading: "", type: "intro", start: 0, end: 2, timestamps: "engine" as const },
    { index: 2, heading: "", type: "story", start: 2.6, end: 10, timestamps: "engine" as const },
  ],
};
const words = [
  ...script.segments[0]!.narration.split(" ").map((text, k) => ({ segment: 0, text, start: k * 0.4, end: k * 0.4 + 0.3 })),
  ...script.segments[1]!.narration.split(" ").map((text, k) => ({ segment: 1, text, start: 2.6 + k * 0.5, end: 2.6 + k * 0.5 + 0.4 })),
];

describe("timeline", () => {
  it("finds cues ignoring case and punctuation", () => {
    const toks = "AWS put DuckDB inside Athena. It's fast".split(" ").map(normWord);
    expect(findCue(toks, "duckdb INSIDE athena")).toBe(2);
    expect(findCue(toks, "it's fast")).toBe(5);
    expect(findCue(toks, "nope")).toBe(-1);
  });

  it("starts beats on their cue words and fills the segment", () => {
    const [intro, story] = planEpisode({ script, timing, words });
    // Intro: one full-length title beat, its own beats ignored.
    expect(intro!.beats).toHaveLength(1);
    expect(intro!.beats[0]!.index).toBe(-1);
    // Story: the first cue comes 1 s in, so the graph absorbs that gap; the stat starts on its cue.
    const sec = (s: number) => Math.round((LEAD_IN + s) * FPS);
    expect(story!.beats.map((b) => b.beat.kind)).toEqual(["graph", "stat"]);
    expect(story!.beats[0]!.from).toBe(story!.from);
    expect(story!.beats[1]!.from).toBe(sec(2.6 + 7 * 0.5));
    const last = story!.beats.at(-1)!;
    expect(last.from + last.durationInFrames).toBe(story!.from + story!.durationInFrames);
    // Terms are overlays, not main beats.
    expect(story!.overlays.map((o) => o.beat.kind)).toEqual(["term"]);
    expect(story!.graph?.nodes.d?.card).toBe(true);
  });

  it("shows a chapter card when the first cue comes late", () => {
    const late = { ...script, segments: [script.segments[0]!, { ...script.segments[1]!, beats: script.segments[1]!.beats.slice(1) }] };
    const [, story] = planEpisode({ script: late, timing, words });
    expect(story!.beats.map((b) => [b.beat.kind, b.index])).toEqual([["headline", -1], ["stat", 0]]);
  });

  it("lays out nodes left to right along edges without overlap", () => {
    const { nodes } = layoutGraph([{ cue: "", kind: "graph", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }], edges: [{ from: "a", to: "b" }, { from: "a", to: "c" }] }]);
    expect(nodes.a!.x).toBeLessThan(nodes.b!.x);
    expect(nodes.b!.x).toBe(nodes.c!.x);
    expect(Math.abs(nodes.b!.y - nodes.c!.y)).toBeGreaterThanOrEqual(nodes.b!.h);
  });

  it("accumulates graph state up to a beat", () => {
    const s = graphState(script.segments[1]!, 2);
    expect(s.nodes.map((n) => n.id)).toEqual(["a", "d"]);
    expect(s.focus).toBe("d");
  });
});
