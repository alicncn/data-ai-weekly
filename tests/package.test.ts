import { describe, expect, it } from "vitest";
import { buildDescription, chapterList, checkChapters, checkDescription, checkThumbText, checkTitle, chooseTitle, parseChapters, thumbText } from "../src/publish/package.js";
import type { Script } from "../src/script/schema.js";

const seg = (type: Script["segments"][number]["type"], heading: string, extra: Partial<Script["segments"][number]> = {}) => ({
  type, storyIds: [], heading, narration: "x", terms: [{ term: "MoE", explanation: "Mixture of experts: only some weights run per token." }], references: [], words: 1, estimatedSeconds: 1, beats: [], ...extra,
});

const script: Script = {
  version: 2, title: "Redshift goes serverless, Qwen3 gets small", week: "2026-W50", generatedAt: "2026-12-07T00:00:00Z", model: "opus", wordsPerMinute: 120,
  segments: [seg("cold-open", "Open"), seg("intro", "Hi"), seg("story", "Redshift goes serverless", { beats: [{ cue: "x", kind: "clash", left: "Amazon Redshift", right: "Apache Iceberg" }] }), seg("paper", "Small models"), seg("outro", "Bye")],
  totalWords: 5, estimatedSeconds: 5,
  references: [{ n: 1, title: "Redshift <news>", source: "AWS", url: "https://aws.amazon.com/a" }, { n: 2, title: "Qwen3", source: "arXiv", url: "https://arxiv.org/abs/1" }],
  tone: { avgSentenceWords: 1, issues: [] },
  warnings: [],
};

describe("YouTube package", () => {
  it("checks titles", () => {
    expect(checkTitle(script.title)).toEqual([]);
    expect(checkTitle("This INSANE model changes everything!!").join(" | ")).toMatch(/hype.*all-caps.*repeated/);
    expect(checkTitle("x".repeat(80))[0]).toMatch(/cut on most screens/);
    expect(checkTitle("x".repeat(101))[0]).toMatch(/max 100/);
  });

  it("picks the script's title when it is an honest option, else the best honest one", () => {
    const titles = [
      { title: "You won't believe Redshift", curiosity: 5, clarity: 2, honesty: 2 },
      { title: "Redshift goes serverless, Qwen3 gets small", curiosity: 3, clarity: 5, honesty: 5 },
      { title: "Serverless Redshift and a tiny Qwen3", curiosity: 4, clarity: 5, honesty: 5 },
    ];
    const packaging = { titles, thumbnail: { lines: [], entities: [] } };
    expect(chooseTitle({ ...script, packaging })).toBe(script.title);
    expect(chooseTitle({ ...script, title: "You won't believe Redshift", packaging })).toBe("Serverless Redshift and a tiny Qwen3");
    expect(chooseTitle(script)).toBe(script.title);
  });

  it("checks and falls back for thumbnail text", () => {
    expect(checkThumbText({ lines: [{ text: "Redshift" }, { text: "goes serverless", accent: true }], entities: [] })).toEqual([]);
    expect(checkThumbText({ lines: [{ text: "one two three four" }, { text: "five six seven" }], entities: [] }).join(" | ")).toMatch(/7 words.*accent/);
    const t = thumbText(script);
    expect(t.lines.map((l) => l.text).join(" ")).toBe("Redshift goes serverless, Qwen3 gets small");
    expect(t.lines.filter((l) => l.accent)).toHaveLength(1);
    expect(t.entities).toEqual(["Amazon Redshift", "Apache Iceberg"]);
    const own = thumbText({ ...script, packaging: { titles: [], thumbnail: { lines: [{ text: "Redshift" }, { text: "serverless" }], entities: ["AWS", "Iceberg", "x"] } } });
    expect(own.lines[1]!.accent).toBe(true);
    expect(own.entities).toEqual(["AWS", "Iceberg"]);
  });

  it("builds chapters and a description with every source", () => {
    const ch = chapterList([{ from: 0, type: "cold-open", heading: "x" }, { from: 150, type: "intro", heading: "Hi" }, { from: 600, type: "story", heading: "Redshift" }, { from: 3000, type: "paper", heading: "Paper" }], 30);
    expect(ch).toEqual([{ seconds: 0, label: "Cold open" }, { seconds: 20, label: "Redshift" }, { seconds: 100, label: "Paper" }]);
    expect(checkChapters(ch)).toEqual([]);
    expect(checkChapters(ch.slice(1)).join(" | ")).toMatch(/at least 3.*0:00/);
    expect(parseChapters("0:00 Cold open\n1:02:05 Late\nnoise")).toEqual([{ seconds: 0, label: "Cold open" }, { seconds: 3725, label: "Late" }]);
    const d = buildDescription(script, ch, { dateRange: "1–7 December 2026", disclosure: "AI voice." });
    expect(d).toContain("CHAPTERS\n0:00 Cold open\n0:20 Redshift\n1:40 Paper");
    expect(d).toContain("[1] Redshift ‹news› (AWS)\nhttps://aws.amazon.com/a");
    expect(d).toContain("TERMS\nMoE: Mixture of experts");
    expect(d.trim().endsWith("AI voice.")).toBe(true);
    expect(checkDescription(d, script)).toEqual([]);
  });

  it("drops the terms when the description is too long", () => {
    const long = { ...script, segments: script.segments.map((s) => ({ ...s, terms: Array.from({ length: 30 }, (_, i) => ({ term: `T${i}${s.heading}`, explanation: "e".repeat(40) })) })) };
    const d = buildDescription(long, []);
    expect(d).not.toContain("TERMS");
    expect(d.length).toBeLessThanOrEqual(5000);
  });
});
