import { XMLParser } from "fast-xml-parser";
import { parseDate } from "../../lib/dates.js";
import { htmlToText, truncate } from "../../lib/text.js";
import type { Fetcher, RawItem } from "../types.js";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: false,
  processEntities: true,
  htmlEntities: true,
});

type Node = Record<string, unknown>;

function asArray<T>(v: T | T[] | undefined): T[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") return text((v as Node)["#text"]);
  return "";
}

function atomLink(links: unknown): string {
  const all = asArray(links as Node | Node[]);
  const alt = all.find((l) => typeof l === "object" && (!l["@_rel"] || l["@_rel"] === "alternate")) ?? all[0];
  if (typeof alt === "string") return alt;
  return alt ? String(alt["@_href"] ?? "") : "";
}

function authorsOf(n: Node): string[] {
  const raw = [...asArray(n["author"] as unknown), ...asArray(n["dc:creator"] as unknown)];
  return raw
    .map((a) => (typeof a === "object" && a && "name" in (a as Node) ? text((a as Node)["name"]) : text(a)))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Parse RSS 2.0, RSS 1.0 (RDF) and Atom documents. */
export function parseFeed(xml: string): RawItem[] {
  const doc = parser.parse(xml) as Node;
  const out: RawItem[] = [];

  const rss = doc["rss"] as Node | undefined;
  const rdf = doc["rdf:RDF"] as Node | undefined;
  const feed = doc["feed"] as Node | undefined;

  const rssItems: Node[] = rss
    ? asArray((rss["channel"] as Node | undefined)?.["item"] as Node | Node[])
    : rdf
      ? asArray(rdf["item"] as Node | Node[])
      : [];

  for (const it of rssItems) {
    const url = text(it["link"]) || text(it["guid"]);
    const title = htmlToText(text(it["title"]));
    if (!url || !title) continue;
    const body = text(it["description"]) || text(it["content:encoded"]);
    out.push({
      url: url.trim(),
      title,
      summary: truncate(htmlToText(body), 600),
      authors: authorsOf(it),
      publishedAt: parseDate(text(it["pubDate"]) || text(it["dc:date"]) || text(it["published"])),
    });
  }

  if (feed) {
    for (const e of asArray(feed["entry"] as Node | Node[])) {
      const url = atomLink(e["link"]);
      const title = htmlToText(text(e["title"]));
      if (!url || !title) continue;
      const body = text(e["summary"]) || text(e["content"]);
      out.push({
        url: url.trim(),
        title,
        summary: truncate(htmlToText(body), 600),
        authors: authorsOf(e),
        publishedAt: parseDate(text(e["published"]) || text(e["updated"])),
      });
    }
  }
  return out;
}

export const fetchRss: Fetcher = async (source, ctx) => {
  const xml = await ctx.http.text(source.url, {
    headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8" },
  });
  return parseFeed(xml);
};
