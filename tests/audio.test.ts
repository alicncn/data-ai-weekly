import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sfxEvents } from "../src/audio/events.js";
import { AudioConfig, mixEpisode, sfxGraph } from "../src/audio/mix.js";
import { makeSfx } from "../src/audio/sfx.js";
import type { Script } from "../src/script/schema.js";
import { estimatedTiming } from "../src/video/props.js";
import type { EpisodeProps } from "../src/video/timeline.js";

const seg = (type: Script["segments"][number]["type"], heading: string, narration: string, kinds: string[]) => ({
  type, storyIds: [], heading, narration, terms: [], references: [], words: narration.split(" ").length, estimatedSeconds: 1,
  beats: kinds.map((kind, k) => ({ cue: narration.split(" ").slice(k * 3, k * 3 + 2).join(" "), kind, title: heading, nodes: [{ id: "a", label: "A" }], stats: [{ label: "x", value: 2 }] })),
});
const props = (): Pick<EpisodeProps, "script" | "timing" | "words" | "sources"> => {
  const script = {
    version: 2, title: "T", week: "2026-W50", generatedAt: "x", model: "m", wordsPerMinute: 120, totalWords: 0, estimatedSeconds: 0, references: [], tone: { avgSentenceWords: 1, issues: [] }, warnings: [],
    segments: [
      seg("intro", "Intro", "This is Data and AI Weekly and here is what happened in the week.", ["headline"]),
      seg("story", "One", "The first story is about databases and how they got faster and cheaper this week for everyone.", ["headline", "graph", "stat"]),
      seg("outro", "Outro", "That is the week and see you next time.", ["headline"]),
    ],
  } as unknown as Script;
  const { timing, words } = estimatedTiming(script, 120);
  return { script, timing, words, sources: {} };
};

describe("sound effects", () => {
  it("places effects from the plan, never closer than the minimum gap", () => {
    const ev = sfxEvents(props());
    expect(ev.filter((e) => e.kind === "paper").length).toBeGreaterThan(0);
    expect(ev.some((e) => e.kind === "whoosh")).toBe(true);
    expect(ev.some((e) => e.kind === "pop")).toBe(true);
    for (let i = 1; i < ev.length; i++) {
      const gap = ev[i]!.at - ev[i - 1]!.at;
      expect(gap).toBeGreaterThanOrEqual(ev[i]!.kind === "paper" && ev[i - 1]!.kind === "paper" ? 0.12 : 0.45);
    }
  });

  it("builds one ffmpeg graph for all effects", () => {
    const g = sfxGraph([{ at: 1, kind: "pop", gain: 1 }, { at: 2.5, kind: "pop", gain: 0.5 }, { at: 3, kind: "tick", gain: 1 }], ["pop", "tick"], 10, -16);
    expect(g).toContain("[0:a]asplit=2");
    expect(g).toContain("adelay=2500:all=1");
    expect(g).toContain("amix=inputs=3");
    expect(g).toMatch(/atrim=0:10\.000\[sfx\]$/);
  });

  it("mixes voice, music and effects to the loudness target", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mix-"));
    const voice = join(dir, "v.mp3"), music = join(dir, "m.mp3");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=6", "-af", "volume=0.2", "-ac", "1", voice]);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=120:duration=3", "-ac", "1", music]);
    const out = join(dir, "mix.mp3");
    const r = await mixEpisode({
      voice, leadIn: 0.5, totalSeconds: 8, music, sfx: { files: await makeSfx(join(dir, "sfx")), events: [{ at: 1, kind: "pop", gain: 1 }] },
      cfg: AudioConfig.parse({}), workDir: dir, out,
    });
    expect(existsSync(out)).toBe(true);
    expect(Math.abs(r.loudness.integrated + 14)).toBeLessThan(1);
    expect(r.music).toBe(true);
  }, 60_000);
});
