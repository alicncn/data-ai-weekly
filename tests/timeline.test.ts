import { describe, expect, it } from "vitest";
import type { Script } from "../src/script/schema.js";
import { readFileSync, readdirSync } from "node:fs";
import { openOnFrontPage, findCue, frontPageItems, graphState, introHighlights, layoutGraph, normWord, planEpisode, slideCounters } from "../src/video/timeline.js";
import { placeClippings } from "../src/video/v2/FrontPage.js";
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

  it("never inserts a section card: the first visual covers a late cue", () => {
    const late = { ...script, segments: [script.segments[0]!, { ...script.segments[1]!, beats: script.segments[1]!.beats.slice(1) }] };
    const [, story] = planEpisode({ script: late, timing, words });
    expect(story!.beats.map((b) => [b.beat.kind, b.index])).toEqual([["stat", 0]]);
    expect(story!.beats[0]!.from).toBe(story!.from);
  });

  it("lights up front-page clippings from intro beats, or in turn without them", () => {
    const withRefs = { ...script, segments: [script.segments[0]!, { ...script.segments[1]!, references: ["https://a.example/x"] }] };
    const cued = introHighlights(withRefs, [{ beat: { cue: "x", kind: "headline", sourceUrl: "https://a.example/x" }, start: 40 }], 0, 100);
    expect(cued).toEqual([{ segment: 1, from: 40 }]);
    const spread = introHighlights(withRefs, [], 0, 100);
    expect(spread).toEqual([{ segment: 1, from: 22 }]);
    const [intro] = planEpisode({ script: withRefs, timing, words });
    expect(intro!.highlights).toHaveLength(1);
  });

  it("builds the front page from the episode: lead, stories, paper, column", () => {
    const s = (type: Parameters<typeof seg>[0], h: string) => ({ ...seg(type, "x"), heading: h, references: [`https://e.com/${h}`] });
    const ep = { ...script, segments: [seg("cold-open", "x"), seg("intro", "x"), s("story", "A"), s("story", "B"), s("brief", "C"), s("paper", "D"), seg("outro", "x")] };
    const sources = { "https://e.com/A": { url: "", title: "", sourceName: "AWS", domain: "", path: "" } };
    const items = frontPageItems({ script: ep, sources });
    expect(items.map((i) => [i.headline, i.size])).toEqual([["A", "lead"], ["B", "large"], ["C", "small"], ["D", "medium"]]);
    expect(items[0]!.publisher).toBe("AWS");
    const { placed, column } = placeClippings(items);
    expect(placed).toHaveLength(4);
    expect(column.map((c) => c.headline)).toEqual(["C"]);
  });

  it("rejects slide-like counters in screen text", () => {
    const bad = { ...script, segments: [{ ...script.segments[1]!, heading: "Story 1/3: Athena" }] };
    expect(slideCounters(bad)).toEqual(["Story 1/3: Athena"]);
    expect(slideCounters(script)).toEqual([]);
  });

  it("keeps progress bars and slide chips out of the video code", () => {
    const dir = "src/video/v2";
    for (const f of readdirSync(dir)) {
      const src = readFileSync(`${dir}/${f}`, "utf8");
      expect(src, f).not.toMatch(/ChapterChip|ProgressBar|const Progress\b|Story \$\{|of \$\{\w*[Cc]ount/);
    }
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

  it("folds a cold open into the front-page intro", () => {
    const cold = { ...seg("cold-open", "Same eval, different answers."), heading: "Hook" };
    const sc = { ...script, segments: [cold, ...script.segments] } as Script;
    const tm = { ...timing, segments: [{ index: 1, heading: "", type: "cold-open", start: 0, end: 1.5, timestamps: "engine" as const }, ...timing.segments.map((t) => ({ ...t, index: t.index + 1, start: t.start + 2, end: t.end + 2 }))] };
    const ws = [{ segment: 0, text: "Same", start: 0, end: 0.3 }, ...words.map((w) => ({ ...w, segment: w.segment + 1, start: w.start + 2, end: w.end + 2 }))];
    const o = openOnFrontPage({ script: sc, timing: tm, words: ws });
    expect(o.script.segments.map((s) => s.type)).toEqual(["intro", "story"]);
    expect(o.script.segments[0]!.narration.startsWith("Same eval")).toBe(true);
    expect(o.timing.segments[0]!.start).toBe(0);
    expect(o.timing.segments[1]!.start).toBe(4.6);
    expect(new Set(o.words.map((w) => w.segment))).toEqual(new Set([0, 1]));
    expect(planEpisode(o)[0]!.type).toBe("intro");
    // Scripts without a cold open are left alone.
    expect(openOnFrontPage({ script, timing, words })).toEqual({ script, timing, words });
  });
});
