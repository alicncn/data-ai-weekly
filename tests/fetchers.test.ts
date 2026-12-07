import { describe, expect, it } from "vitest";
import { arxivQueryUrl } from "../src/collect/fetchers/arxiv.js";
import { fetchHackerNews } from "../src/collect/fetchers/hackernews.js";
import { fetchHfPapers } from "../src/collect/fetchers/hfPapers.js";
import { extractLinks, fetchHtmlIndex, parseArticle } from "../src/collect/fetchers/htmlIndex.js";
import { fetchReddit } from "../src/collect/fetchers/reddit.js";
import { parseFeed } from "../src/collect/fetchers/rss.js";
import { SourceConfig } from "../src/lib/schema.js";
import { fixture, fixtureHttp } from "./fixtureHttp.js";

const window = { since: new Date("2026-11-30T00:00:00Z"), until: new Date("2026-12-07T00:00:00Z") };
const ctx = (http: ReturnType<typeof fixtureHttp>) => ({ http, window, log: () => {} });
const src = (o: Partial<SourceConfig> & Pick<SourceConfig, "kind" | "url">) =>
  SourceConfig.parse({ id: "s", name: "S", category: "labs", ...o });

describe("parseFeed", () => {
  it("reads RSS 2.0", () => {
    const items = parseFeed(fixture("feed-rss.xml"));
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      title: "Scaling laws & data quality",
      summary: "Why data quality beats size.",
      authors: ["Jane Doe"],
    });
    expect(items[0]!.publishedAt?.toISOString()).toBe("2026-12-03T10:00:00.000Z");
  });
  it("reads Atom", () => {
    const [e] = parseFeed(fixture("feed-atom.xml"));
    expect(e).toMatchObject({ url: "https://lab.example.com/blog/model-x/", title: "Introducing Model X", authors: ["Lab Team"] });
    expect(e!.publishedAt?.toISOString()).toBe("2026-12-05T15:00:00.000Z");
  });
});

describe("html-index", () => {
  it("extracts unique matching article links", () => {
    const links = extractLinks(fixture("index.html"), "https://www.labco.example/news", "labco\\.example/news/[a-z0-9-]+$", "/news/features$");
    expect(links).toEqual(["https://www.labco.example/news/introducing-tool-y", "https://www.labco.example/news/old-thing"]);
  });
  it("parses an article page, preferring the first date", () => {
    const a = parseArticle(fixture("article-tool-y.html"), "https://x/y");
    expect(a).toMatchObject({ title: "Introducing Tool Y", summary: "Tool Y helps you & your team." });
    expect(a!.publishedAt?.toISOString().slice(0, 10)).toBe("2026-12-06");
  });
  it("opens each article", async () => {
    const http = fixtureHttp({
      "https://www.labco.example/news/introducing-tool-y": fixture("article-tool-y.html"),
      "https://www.labco.example/news/old-thing": fixture("article-old.html"),
      "https://www.labco.example/news": fixture("index.html"),
    });
    const items = await fetchHtmlIndex(
      src({ kind: "html-index", url: "https://www.labco.example/news", linkPattern: "labco\\.example/news/[a-z0-9-]+$", excludePattern: "/features$" }),
      ctx(http),
    );
    expect(items.map((i) => i.title)).toEqual(["Introducing Tool Y", "Old thing"]);
  });
});

describe("API fetchers", () => {
  it("HF daily papers: one call per day, upvotes as signal", async () => {
    const http = fixtureHttp({ "https://hf.test/api": fixture("hf.json") });
    const items = await fetchHfPapers(src({ kind: "hf-papers", url: "https://hf.test/api" }), ctx(http));
    expect(http.calls).toHaveLength(8);
    expect(items[0]).toMatchObject({ arxivId: "2612.01234", url: "https://arxiv.org/abs/2612.01234", signals: { hfUpvotes: 120 } });
  });
  it("Hacker News: de-duplicates hits across queries", async () => {
    const http = fixtureHttp({ "https://hn.test": fixture("hn.json") });
    const items = await fetchHackerNews(src({ kind: "hackernews", url: "https://hn.test/search", queries: ["AI", "LLM"] }), ctx(http));
    expect(http.calls).toHaveLength(2);
    expect(items).toHaveLength(3);
    expect(items[1]!.signals).toMatchObject({ hnPoints: 900, hnUrl: "https://news.ycombinator.com/item?id=222" });
    expect(decodeURIComponent(http.calls[0]!)).toContain("created_at_i>1795996800");
  });
  it("Reddit: skips stickied and low-score posts", async () => {
    const http = fixtureHttp({ "https://reddit.test": fixture("reddit.json") });
    const items = await fetchReddit(src({ kind: "reddit", url: "https://reddit.test/top.json" }), ctx(http));
    expect(items).toHaveLength(1);
    expect(items[0]!.signals?.redditScore).toBe(300);
  });
  it("arXiv query covers the window", () => {
    const u = decodeURIComponent(arxivQueryUrl("https://export.arxiv.org/api/query", "cs.LG", window.since, window.until, 50));
    expect(u).toContain("cat:cs.LG+AND+submittedDate:[202611300000+TO+202612070000]");
  });
});

describe("failure reporting", () => {
  it("a fetcher whose every request fails throws, so the source shows as down", async () => {
    const http = fixtureHttp({});
    await expect(fetchHackerNews(src({ kind: "hackernews", url: "https://hn.test/search", queries: ["AI", "LLM"] }), ctx(http))).rejects.toThrow(
      /all 2 queries failed/,
    );
    await expect(fetchHfPapers(src({ kind: "hf-papers", url: "https://hf.test/api" }), ctx(http))).rejects.toThrow(/all 8 days failed/);
  });
});
