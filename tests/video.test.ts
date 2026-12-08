import { describe, expect, it } from "vitest";
import { FPS, LEAD_IN, TAIL, buildScenes, chapters, formatClock, revealAt, totalFrames } from "../src/video/model.js";
import type { Script } from "../src/script/schema.js";
import type { NarrationTiming } from "../src/voice/narrate.js";

const seg = (type: Script["segments"][number]["type"], heading: string, refs: string[] = []) => ({
  type, storyIds: [], heading, narration: "x", terms: [{ term: "T", explanation: "E" }], references: refs, words: 1, estimatedSeconds: 1,
  beats: ["a", "b", "c", "d"].map((title) => ({ cue: "x", kind: "headline" as const, title })),
});

const script: Script = {
  version: 2, title: "T", week: "2026-W50", generatedAt: "2026-12-07T00:00:00Z", model: "opus", wordsPerMinute: 120,
  segments: [seg("intro", "Hi"), seg("story", "A", ["u1", "u2", "u1"]), seg("story", "B", ["u2"]), seg("paper", "Deep"), seg("outro", "Bye")],
  totalWords: 5, estimatedSeconds: 5,
  references: [{ n: 1, title: "t1", source: "S1", url: "u1" }, { n: 2, title: "t2", source: "S2", url: "u2" }],
  tone: { avgSentenceWords: 1, issues: [] },
  warnings: [],
};
const timing: NarrationTiming = {
  week: "2026-W50", engine: "test", file: "narration.mp3", duration: 100, gapSeconds: 0.6,
  segments: [0, 20, 40, 60, 80].map((start, index) => ({ index, heading: "", type: "story", start, end: start + 19, timestamps: "engine" as const })),
};

describe("video model", () => {
  it("covers the whole video with back-to-back scenes", () => {
    const scenes = buildScenes(script, timing);
    expect(scenes[0]!.from).toBe(0);
    for (let i = 1; i < scenes.length; i++) expect(scenes[i]!.from).toBe(scenes[i - 1]!.from + scenes[i - 1]!.durationInFrames);
    const last = scenes.at(-1)!;
    expect(last.from + last.durationInFrames).toBe(totalFrames(timing));
    expect(totalFrames(timing)).toBe(Math.ceil((LEAD_IN + 100 + TAIL) * FPS));
    expect(scenes[1]!.from).toBe(Math.round((LEAD_IN + 20) * FPS));
  });

  it("labels stories, dedupes sources and caps bullets", () => {
    const [, a, b, deep, outro] = buildScenes(script, timing);
    expect(a!.label).toBe("Story 1 of 2");
    expect(b!.label).toBe("Story 2 of 2");
    expect(deep!.label).toBe("Paper");
    expect(outro!.label).toBe("Wrap-up");
    expect(a!.sources.map((s) => s.n)).toEqual([1, 2]);
    expect(a!.bullets).toHaveLength(3);
    expect(a!.bullets.map((x) => x.at)).toEqual([...a!.bullets.map((x) => x.at)].sort((x, y) => x - y));
  });

  it("throws when timing is missing a segment", () => {
    expect(() => buildScenes(script, { ...timing, segments: timing.segments.slice(0, 2) })).toThrow(/No timing/);
  });

  it("reveals items inside the scene", () => {
    expect(revealAt(0, 1, 100)).toBe(10);
    expect(revealAt(0, 3, 100, 0.1, 0.7)).toBe(10);
    expect(revealAt(2, 3, 100, 0.1, 0.7)).toBe(70);
  });

  it("makes YouTube chapters starting at 0:00", () => {
    const ch = chapters(buildScenes(script, timing));
    expect(ch[0]).toMatchObject({ title: "Intro", seconds: 0 });
    expect(ch[1]!.seconds).toBe(20);
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(605)).toBe("10:05");
    expect(formatClock(3725)).toBe("1:02:05");
  });
});
