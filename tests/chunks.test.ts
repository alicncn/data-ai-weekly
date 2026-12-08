import { describe, expect, it } from "vitest";
import type { Script } from "../src/script/schema.js";
import { episodeChunks } from "../src/video/chunks.js";
import { estimatedTiming } from "../src/video/props.js";
import { totalFramesFor, type EpisodeProps } from "../src/video/timeline.js";

const seg = (type: Script["segments"][number]["type"], heading: string, narration: string) => ({
  type, storyIds: [], heading, narration, beats: [{ cue: narration.split(" ").slice(0, 2).join(" "), kind: "headline" as const, title: heading }],
  terms: [], references: [], words: narration.split(" ").length, estimatedSeconds: 1,
});
const mk = (story2: string): EpisodeProps => {
  const script = {
    version: 2 as const, title: "T", week: "2026-W50", generatedAt: "x", model: "m", wordsPerMinute: 120, totalWords: 0, estimatedSeconds: 0,
    references: [], tone: { avgSentenceWords: 1, issues: [] }, warnings: [],
    segments: [
      seg("intro", "Intro", "This is Data and AI Weekly. Here is the week."),
      seg("story", "One", "The first story is about databases and how they got faster this week."),
      seg("story", "Two", story2),
      seg("story", "Three", "The third story is about agents that write and run their own tests."),
      seg("brief", "Brief", "In brief, a few smaller things happened that are worth a look."),
      seg("outro", "Outro", "That is the week. See you next time."),
    ],
  } as unknown as Script;
  const { timing, words } = estimatedTiming(script, 120);
  return { script, timing, words, audioFile: "", sources: {}, logos: {}, icons: {} };
};

describe("episode chunks", () => {
  const a = episodeChunks(mk("The second story is about a new open model."), "c1");

  it("covers every frame once, one piece per segment", () => {
    const props = mk("The second story is about a new open model.");
    expect(a).toHaveLength(6);
    expect(a[0]!.frameRange[0]).toBe(0);
    for (let i = 1; i < a.length; i++) expect(a[i]!.frameRange[0]).toBe(a[i - 1]!.frameRange[1] + 1);
    expect(a.at(-1)!.frameRange[1]).toBe(totalFramesFor(props.timing) - 1);
  });

  it("keeps the keys of pieces a changed story does not touch", () => {
    const b = episodeChunks(mk("The second story is about a much larger new open model from a big lab."), "c1");
    const changed = a.map((c, i) => c.key !== b[i]!.key);
    // Only story 2 and story 3 (which opens with story 2's cross-fade) change.
    expect(changed).toEqual([false, false, true, true, false, false]);
    // Story 3 starts later now, but only its first frames show story 2.
    expect(b[4]!.frameRange[0]).toBeGreaterThan(a[4]!.frameRange[0]);
  });

  it("re-renders the front page when a headline changes", () => {
    const p = mk("The second story is about a new open model.");
    p.script.segments[2]!.heading = "Two, renamed";
    const b = episodeChunks(p, "c1");
    expect(b.map((c, i) => c.key !== a[i]!.key)).toEqual([true, true, true, true, false, false]);
  });

  it("re-renders everything when the drawing code changes", () => {
    const c = episodeChunks(mk("The second story is about a new open model."), "c2");
    expect(c.every((x, i) => x.key !== a[i]!.key)).toBe(true);
  });
});
