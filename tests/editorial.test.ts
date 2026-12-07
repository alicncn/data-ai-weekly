import { describe, expect, it } from "vitest";
import { collect } from "../src/collect/collect.js";
import { discoveredToItem, editorialScore, runEditorial } from "../src/editorial/editorial.js";
import { extractJson, type Llm, type LlmRequest } from "../src/editorial/llm.js";
import { renderEditorial } from "../src/editorial/report.js";
import { SourcesFile } from "../src/lib/schema.js";
import { fixture, fixtureHttp } from "./fixtureHttp.js";

const config = SourcesFile.parse({
  sources: [
    { id: "news", name: "Newsletter", category: "newsletters", kind: "rss", url: "https://news.test/feed" },
    { id: "lab", name: "Lab", category: "labs", kind: "rss", url: "https://lab.test/feed" },
    { id: "hf", name: "HF Papers", category: "papers", kind: "hf-papers", url: "https://hf.test/api" },
    { id: "hn", name: "Hacker News", category: "community", kind: "hackernews", url: "https://hn.test/search", queries: ["AI"] },
  ],
});
const routes = {
  "https://news.test/feed": fixture("feed-rss.xml"),
  "https://lab.test/feed": fixture("feed-atom.xml"),
  "https://hf.test/api": fixture("hf.json"),
  "https://hn.test": fixture("hn.json"),
};

/** Scripted stand-in for Claude: answers by request label. */
class FakeLlm implements Llm {
  model = "fake";
  requests: LlmRequest<unknown>[] = [];
  async json<T>(req: LlmRequest<T>): Promise<T> {
    this.requests.push(req as LlmRequest<unknown>);
    if (req.label === "discover") {
      return req.schema.parse({
        items: [
          { url: "https://cloud.test/athena-duckdb?utm_source=x", title: "Athena on DuckDB", publisher: "AWS", publishedDate: "2026-12-01", category: "data-engineering", summary: "Athena runs on DuckDB." },
          { url: "https://cloud.test/old", title: "Old news", publisher: "AWS", publishedDate: "2026-10-01", category: "labs", summary: "Too old." },
          { url: "https://lab.example.com/blog/model-x/", title: "Dup of Model X", publisher: "Lab", publishedDate: "2026-12-05", category: "labs", summary: "dup" },
        ],
      });
    }
    if (req.label.startsWith("screen")) {
      const ids = [...req.prompt.matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]!);
      return req.schema.parse({
        results: ids.map((id) => {
          const line = req.prompt.split("\n").find((l) => l.includes(`"id":"${id}"`))!;
          const good = /Athena|Great Paper|Model X/.test(line);
          return { id, relevance: good ? 9 : 2, practicalValue: good ? 8 : 2, importance: good ? 8 : 1, isHype: /duck-ext/.test(line), topic: "t", reason: "r" };
        }),
      });
    }
    const ids = [...req.prompt.matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]!);
    return req.schema.parse({
      theme: "Data infra for agents",
      tldr: ["One", "Two", "Three"],
      stories: [
        { id: ids[0], section: "top-story", headline: "H1", whyItMatters: "W", practicalTakeaway: "P", relatedIds: ["nope"], terms: [{ term: "MoE", explanation: "Mixture of experts" }] },
        { id: "invented-id", section: "paper", headline: "Fake", whyItMatters: "W", practicalTakeaway: "P", relatedIds: [], terms: [] },
        { id: ids[1], section: "data-engineering", headline: "H2", whyItMatters: "W", practicalTakeaway: "P", relatedIds: [], terms: [] },
      ],
      deepDive: { id: ids[0], reason: "Because." },
    });
  }
}

async function run(llm = new FakeLlm()) {
  const http = fixtureHttp(routes);
  const collection = await collect({ http, config, until: new Date("2026-12-07T19:00:00Z") });
  return { llm, result: await runEditorial({ llm, http, collection, batchSize: 2 }) };
}

describe("editorial", () => {
  it("adds web-search finds, screens in batches, and keeps only real references", async () => {
    const { llm, result } = await run();
    expect(result.stats.discovered).toBe(1); // old and duplicate dropped
    const screenCalls = llm.requests.filter((r) => r.label.startsWith("screen"));
    expect(screenCalls.length).toBeGreaterThan(1);
    expect(screenCalls.every((r) => !r.tools?.length)).toBe(true);
    expect(llm.requests.find((r) => r.label === "discover")?.tools).toEqual(["WebSearch"]);
    expect(result.stats.screened).toBe(result.stats.candidates);

    expect(result.selection.stories.map((s) => s.headline)).toEqual(["H1", "H2"]);
    expect(result.selection.stories[0]!.relatedIds).toEqual([]);
    for (const s of result.selection.stories) expect(result.references[s.id]).toBeDefined();
    // Highest editorial scores first, low-relevance items last.
    expect(result.shortlist[0]!.editorialScore).toBeGreaterThan(result.shortlist.at(-1)!.editorialScore);
    const athena = result.shortlist.find((i) => i.title === "Athena on DuckDB")!;
    expect(athena.url).toBe("https://cloud.test/athena-duckdb");
    expect(athena.sourceId).toBe("web-search");
  });

  it("renders the episode plan with links", async () => {
    const md = renderEditorial((await run()).result);
    expect(md).toContain("**Theme:** Data infra for agents");
    expect(md).toContain("## Top stories");
    expect(md).toContain("*MoE*: Mixture of experts");
    expect(md).toContain("## Deep dive of the week");
    expect(md).not.toContain("Fake");
  });

  it("continues without web search when discovery fails", async () => {
    class NoSearch extends FakeLlm {
      override async json<T>(req: LlmRequest<T>): Promise<T> {
        if (req.label === "discover") throw new Error("search down");
        return super.json(req);
      }
    }
    const { result } = await run(new NoSearch());
    expect(result.stats.discovered).toBe(0);
    expect(result.selection.stories.length).toBeGreaterThan(0);
  });
});

describe("helpers", () => {
  const item = { signals: {} } as Parameters<typeof editorialScore>[1];
  it("editorialScore weighs relevance and practical value, penalizes hype", () => {
    const v = { id: "x", relevance: 10, practicalValue: 10, importance: 10, isHype: false, topic: "", reason: "" };
    expect(editorialScore(v, item)).toBe(10);
    expect(editorialScore({ ...v, isHype: true }, item)).toBe(8);
    expect(editorialScore({ ...v, relevance: 99 }, item)).toBe(10);
    expect(editorialScore(undefined, item)).toBe(0);
    expect(editorialScore(v, { signals: { hnPoints: 999 } } as typeof item)).toBe(11);
  });
  it("discoveredToItem rejects bad URLs and out-of-window dates", () => {
    const d = { url: "notaurl", title: "t", publisher: "p", publishedDate: "2026-12-02", category: "labs" as const, summary: "" };
    const since = new Date("2026-11-30"), until = new Date("2026-12-07");
    expect(discoveredToItem(d, since, until, new Set())).toBeUndefined();
    expect(discoveredToItem({ ...d, url: "https://a.test/x", publishedDate: "garbage" }, since, until, new Set())).toBeUndefined();
    expect(discoveredToItem({ ...d, url: "https://a.test/x" }, since, until, new Set())?.sourceId).toBe("web-search");
  });
  it("extractJson handles fences and prose", () => {
    expect(extractJson('Here you go:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('text {"b":{"c":2}} more')).toEqual({ b: { c: 2 } });
    expect(() => extractJson("nothing")).toThrow();
  });
});

describe("jsonSchemaFor", () => {
  it("emits draft-07 without a $schema key", async () => {
    const { jsonSchemaFor } = await import("../src/editorial/llm.js");
    const { Selection } = await import("../src/editorial/schema.js");
    const s = jsonSchemaFor(Selection);
    expect(s.$schema).toBeUndefined();
    expect(s.type).toBe("object");
    expect(JSON.stringify(s)).not.toContain("2020-12");
  });
});
