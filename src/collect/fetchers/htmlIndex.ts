import { extractPublishedDate } from "../../lib/dates.js";
import { mapLimit } from "../../lib/http.js";
import { decodeEntities, htmlToText, truncate } from "../../lib/text.js";
import { absoluteUrl, canonicalUrl } from "../../lib/url.js";
import type { Fetcher, RawItem } from "../types.js";

const HTML_ACCEPT = { accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "en-US,en;q=0.8" };

/** All unique article links on an index page that match the source's patterns. */
export function extractLinks(html: string, baseUrl: string, linkPattern: string, excludePattern?: string): string[] {
  const include = new RegExp(linkPattern);
  const exclude = excludePattern ? new RegExp(excludePattern) : undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    const abs = absoluteUrl(decodeEntities(m[1]!), baseUrl);
    if (!abs || !include.test(abs) || exclude?.test(abs)) continue;
    const key = canonicalUrl(abs);
    if (key === canonicalUrl(baseUrl) || seen.has(key)) continue;
    seen.add(key);
    out.push(abs);
  }
  return out;
}

function meta(html: string, names: string[]): string | undefined {
  for (const name of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i");
    const m = html.match(re1) ?? html.match(re2);
    if (m?.[1]) return decodeEntities(m[1]).trim();
  }
  return undefined;
}

/** Title, description and date from a single article page. */
export function parseArticle(html: string, url: string): RawItem | undefined {
  const title = meta(html, ["og:title", "twitter:title"]) ?? htmlToText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  if (!title) return undefined;
  const summary = meta(html, ["og:description", "description", "twitter:description"]) ?? "";
  const author = meta(html, ["author", "article:author"]);
  return {
    url,
    title: title.replace(/\s+\|\s+[^|]{2,40}$/, "").trim() || title,
    summary: truncate(summary, 600),
    authors: author ? [author] : [],
    publishedAt: extractPublishedDate(html),
  };
}

/**
 * For sites without a feed: read the index page, open the newest N article
 * links and read each page's title/description/publication date.
 */
export const fetchHtmlIndex: Fetcher = async (source, ctx) => {
  if (!source.linkPattern) throw new Error(`html-index source ${source.id} needs linkPattern`);
  const index = await ctx.http.text(source.url, { headers: HTML_ACCEPT });
  const links = extractLinks(index, source.url, source.linkPattern, source.excludePattern).slice(0, source.maxArticles);
  const items = await mapLimit(links, 4, async (link) => {
    try {
      return parseArticle(await ctx.http.text(link, { headers: HTML_ACCEPT }), link);
    } catch (err) {
      ctx.log(`  ${source.id}: could not open ${link}: ${(err as Error).message}`);
      return undefined;
    }
  });
  return items.filter((i): i is RawItem => i !== undefined);
};
