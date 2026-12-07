import { describe, expect, it } from "vitest";
import type { Llm, LlmRequest } from "../src/editorial/llm.js";
import { EditorialResult } from "../src/editorial/schema.js";
import { renderScript } from "../src/script/report.js";
import { checkDraft, countWords, planText, referenceList, writeScript } from "../src/script/script.js";

const item = (id: string, url: string, title: string) => ({
  id, url, canonicalUrl: url, title, summary: `About ${title}`, authors: [], publishedAt: "2026-12-02T00:00:00.000Z",
  sourceId: "s", sourceName: "Src", category: "labs", alsoSeenIn: [], signals: {}, score: 0, linkStatus: "ok", shortlisted: true, editorialScore: 8,
});
const editorial = EditorialResult.parse({
  week: "2026-W50", since: "2026-11-30T19:00:00.000Z", until: "2026-12-07T19:00:00.000Z", generatedAt: "x", model: "fake",
  selection: {
    theme: "Theme", tldr: ["a"],
    stories: [
      { id: "a1", section: "top-story", headline: "Story A", whyItMatters: "W", practicalTakeaway: "P", relatedIds: ["a2"], terms: [{ term: "MoE", explanation: "experts" }] },
      { id: "b1", section: "paper", headline: "Story B", whyItMatters: "W", practicalTakeaway: "P", relatedIds: [], terms: [] },
    ],
    deepDive: { id: "b1", reason: "R" },
  },
  references: { a1: item("a1", "https://a.test/1", "A one"), a2: item("a2", "https://a.test/2", "A two"), b1: item("b1", "https://b.test/1", "B one") },
  shortlist: [], stats: { candidates: 3, discovered: 0, screened: 3, screenFailures: 0 },
});

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
const draft = (storyWords: number, refs = ["https://a.test/1"]) => ({
  title: "Data and AI Weekly: test",
  segments: [
    { type: "intro", heading: "Intro", narration: words(70), onScreen: ["x"], terms: [], references: [] },
    { type: "story", storyId: "a1", heading: "A", narration: words(storyWords), onScreen: ["1", "2", "3", "4"], terms: [{ term: "MoE", explanation: "experts" }], references: refs },
    { type: "story", storyId: "b1", heading: "B", narration: words(storyWords), onScreen: [], terms: [], references: [] },
    { type: "outro", heading: "Outro", narration: words(50), onScreen: [], terms: [], references: [] },
  ],
});

class FakeLlm implements Llm {
  model = "fake";
  requests: LlmRequest<unknown>[] = [];
  constructor(private readonly drafts: unknown[]) {}
  async json<T>(req: LlmRequest<T>): Promise<T> {
    this.requests.push(req as LlmRequest<unknown>);
    return req.schema.parse(this.drafts.shift());
  }
}

describe("script", () => {
  it("plan text carries links, summaries and terms", () => {
    const p = planText(editorial);
    expect(p).toContain("Primary link: https://a.test/1");
    expect(p).toContain("Related links: https://a.test/2");
    expect(p).toContain("MoE = experts");
    expect(p).toContain("DEEP DIVE id=b1");
  });

  it("reference list is numbered in episode order without duplicates", () => {
    expect(referenceList(editorial).map((r) => [r.n, r.url])).toEqual([
      [1, "https://a.test/1"], [2, "https://a.test/2"], [3, "https://b.test/1"],
    ]);
  });

  it("accepts a draft in range with one call, and cleans references", async () => {
    const llm = new FakeLlm([draft(700, ["https://a.test/1", "https://invented.test"])]);
    const s = await writeScript({ llm, editorial, minWords: 1300, maxWords: 1600, wordsPerMinute: 150 });
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]!.tools).toEqual(["WebFetch"]);
    expect(s.totalWords).toBe(70 + 700 + 700 + 50);
    expect(s.estimatedSeconds).toBe(Math.round((1520 / 150) * 60));
    expect(s.segments[1]!.references).toEqual(["https://a.test/1"]);
    expect(s.segments[1]!.onScreen).toHaveLength(3);
    expect(s.segments[2]!.references).toEqual(["https://b.test/1"]); // filled from the story's primary link
    expect(s.warnings.some((w) => w.includes("invented.test"))).toBe(true);
  });

  it("revises once when the draft is too short, then stops", async () => {
    const llm = new FakeLlm([draft(100), draft(150)]);
    const s = await writeScript({ llm, editorial, minWords: 1300, maxWords: 1600, wordsPerMinute: 150 });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]!.prompt).toContain("must be 1300-1600");
    expect(llm.requests[1]!.tools ?? []).toEqual([]);
    expect(s.warnings.some((w) => w.includes("words"))).toBe(true);
  });

  it("flags missing stories", () => {
    const d = draft(700);
    d.segments.splice(2, 1);
    expect(checkDraft(d as never, editorial, 1, 99999)).toEqual(["missing stories: Story B"]);
  });

  it("renders timestamps and references", async () => {
    const s = await writeScript({ llm: new FakeLlm([draft(700)]), editorial, minWords: 1300, maxWords: 1600, wordsPerMinute: 150 });
    const md = renderScript(s);
    expect(md).toContain("## 0:00 · Intro");
    expect(md).toContain("## 0:28 · A [1]");
    expect(md).toContain("1. [A one](https://a.test/1) (Src)");
    expect(countWords("  a b\n c ")).toBe(3);
  });
});

describe("word budget", () => {
  it("keeps 120 wpm episodes under 10 minutes including pauses", async () => {
    const { wordBudget } = await import("../src/script/script.js");
    const b = wordBudget(120);
    expect(b).toEqual({ min: 1020, max: 1124 });
    expect((b.max / 120) * 60 + 13 * 0.6).toBeLessThan(600);
  });
});
