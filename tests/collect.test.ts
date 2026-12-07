import { describe, expect, it } from "vitest";
import { collect } from "../src/collect/collect.js";
import { scoreItem } from "../src/collect/rank.js";
import { renderReport } from "../src/collect/report.js";
import { SourcesFile } from "../src/lib/schema.js";
import { fixture, fixtureHttp } from "./fixtureHttp.js";

const config = SourcesFile.parse({
  shortlist: { overall: 10, perCategory: 5 },
  sources: [
    { id: "news", name: "Newsletter", category: "newsletters", kind: "rss", url: "https://news.test/feed", weight: 1.3 },
    { id: "lab", name: "Lab", category: "labs", kind: "rss", url: "https://lab.test/feed", weight: 1.6 },
    { id: "hf", name: "HF Papers", category: "papers", kind: "hf-papers", url: "https://hf.test/api", weight: 0.8 },
    { id: "hn", name: "Hacker News", category: "community", kind: "hackernews", url: "https://hn.test/search", queries: ["AI"], weight: 0.5 },
    { id: "rd", name: "r/ML", category: "community", kind: "reddit", url: "https://reddit.test/top.json", weight: 0.5 },
    { id: "down", name: "Down", category: "labs", kind: "rss", url: "https://down.test/feed" },
  ],
});

async function run(statuses: Record<string, number> = {}) {
  const http = fixtureHttp(
    {
      "https://news.test/feed": fixture("feed-rss.xml"),
      "https://lab.test/feed": fixture("feed-atom.xml"),
      "https://hf.test/api": fixture("hf.json"),
      "https://hn.test": fixture("hn.json"),
      "https://reddit.test": fixture("reddit.json"),
    },
    statuses,
  );
  return collect({ http, config, until: new Date("2026-12-07T19:00:00Z") });
}

describe("collect", () => {
  it("merges duplicates, attaches community signals and ranks", async () => {
    const r = await run();
    expect(r.week).toBe("2026-W50");

    const paper = r.items.find((i) => i.arxivId === "2612.01234")!;
    expect(paper.sourceId).toBe("hf");
    expect(paper.alsoSeenIn.sort()).toEqual(["hn", "rd"]);
    expect(paper.signals).toMatchObject({ hfUpvotes: 120, hnPoints: 400, redditScore: 300 });

    const model = r.items.find((i) => i.title === "Introducing Model X")!;
    expect(model.sourceId).toBe("lab"); // lab post wins over the HN copy
    expect(model.signals.hnPoints).toBe(900);

    // Out-of-window post is gone; HN-only story stays as a community pick.
    expect(r.items.some((i) => i.title === "Old post")).toBe(false);
    expect(r.items.find((i) => i.url.includes("duck-ext"))?.category).toBe("community");

    // Ranked by score, signals lift the paper and the lab post to the top.
    expect(r.items.map((i) => i.score)).toEqual([...r.items.map((i) => i.score)].sort((a, b) => b - a));
    expect(r.items.slice(0, 2).map((i) => i.title).sort()).toEqual(["A Great Paper", "Introducing Model X"]);
  });

  it("records failing sources without stopping the run", async () => {
    const r = await run();
    const down = r.sources.find((s) => s.sourceId === "down")!;
    expect(down.ok).toBe(false);
    expect(down.error).toContain("404");
    expect(r.sources.filter((s) => s.ok)).toHaveLength(5);
  });

  it("drops shortlisted items whose link is broken and flags bot-blocked ones", async () => {
    const r = await run({ "https://lab.example.com": 404, "https://github.com": 403 });
    expect(r.items.some((i) => i.title === "Introducing Model X")).toBe(false);
    expect(r.dropped.some((d) => d.reason.includes("link check failed"))).toBe(true);
    expect(r.items.find((i) => i.url.includes("duck-ext"))?.linkStatus).toBe("bot-blocked");
    expect(r.items.filter((i) => i.shortlisted).every((i) => i.linkStatus !== "unchecked")).toBe(true);
  });

  it("renders a readable report", async () => {
    const md = renderReport(await run());
    expect(md).toContain("# Data & AI Weekly · 2026-W50");
    expect(md).toContain("[A Great Paper](https://arxiv.org/abs/2612.01234)");
    expect(md).toContain("| down | ❌ |");
  });
});

describe("scoreItem", () => {
  it("community attention outweighs a slightly higher source weight", () => {
    const base = {
      id: "x", url: "https://a", canonicalUrl: "a", title: "t", summary: "", authors: [], publishedAt: "2026-12-01T00:00:00Z",
      sourceId: "s", sourceName: "S", category: "labs" as const, alsoSeenIn: [], score: 0, linkStatus: "ok" as const, shortlisted: false,
    };
    expect(scoreItem({ ...base, signals: { hnPoints: 500 } }, 1)).toBeGreaterThan(scoreItem({ ...base, signals: {} }, 1.6));
  });
});

describe("topic filter", () => {
  it("drops off-topic titles and strips tracking params from links", async () => {
    const filtered = SourcesFile.parse({
      ...config,
      sources: config.sources.map((s) => (s.id === "hn" ? { ...s, titlePattern: "\\b(paper|model)\\b" } : s)),
    });
    const http = fixtureHttp({
      "https://news.test/feed": fixture("feed-rss.xml"),
      "https://lab.test/feed": fixture("feed-atom.xml"),
      "https://hf.test/api": fixture("hf.json"),
      "https://hn.test": fixture("hn.json"),
      "https://reddit.test": fixture("reddit.json"),
    });
    const r = await collect({ http, config: filtered, until: new Date("2026-12-07T19:00:00Z") });
    expect(r.items.some((i) => i.url.includes("duck-ext"))).toBe(false);
    expect(r.items.find((i) => i.title === "Scaling laws & data quality")?.url).toBe("https://example.substack.com/p/scaling-laws");
  });
});
