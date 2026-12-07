import { describe, expect, it } from "vitest";
import { extractPublishedDate, isoWeekLabel } from "../src/lib/dates.js";
import { htmlToText, titleKey } from "../src/lib/text.js";
import { arxivIdFromUrl, canonicalUrl } from "../src/lib/url.js";

describe("canonicalUrl", () => {
  it("drops scheme, www, tracking params, fragment and trailing slash", () => {
    expect(canonicalUrl("https://www.Example.com/a/b/?utm_source=x&id=2#top")).toBe("example.com/a/b?id=2");
  });
  it("collapses every arXiv-style link to the paper id", () => {
    for (const u of [
      "https://arxiv.org/abs/2612.01234",
      "https://arxiv.org/abs/2612.01234v3",
      "http://arxiv.org/pdf/2612.01234v2.pdf",
      "https://huggingface.co/papers/2612.01234",
      "https://www.alphaxiv.org/abs/2612.01234",
    ]) {
      expect(canonicalUrl(u)).toBe("arxiv:2612.01234");
    }
    expect(arxivIdFromUrl("https://example.com")).toBeUndefined();
  });
});

describe("dates", () => {
  it("ISO week label", () => {
    expect(isoWeekLabel(new Date("2026-12-07T12:00:00Z"))).toBe("2026-W50");
    expect(isoWeekLabel(new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
  });
  it("prefers meta tags, then <time>, then plain text dates", () => {
    expect(extractPublishedDate('<meta property="article:published_time" content="2026-12-01T09:00:00Z">')?.toISOString()).toBe(
      "2026-12-01T09:00:00.000Z",
    );
    expect(extractPublishedDate('{"datePublished":"2026-12-02"}')?.toISOString().slice(0, 10)).toBe("2026-12-02");
    expect(extractPublishedDate("<time>Dec 5, 2026</time>")?.getFullYear()).toBe(2026);
    expect(extractPublishedDate("<p>Posted December 3, 2026</p>")?.getDate()).toBe(3);
    expect(extractPublishedDate("<p>nothing here</p>")).toBeUndefined();
  });
});

describe("text", () => {
  it("strips html and decodes entities", () => {
    expect(htmlToText("<p>A &amp; B&#39;s <b>test</b></p><script>x()</script>")).toBe("A & B's test");
  });
  it("normalizes titles for fuzzy matching", () => {
    expect(titleKey("Introducing: Model-X!")).toBe(titleKey("introducing model x"));
  });
});
