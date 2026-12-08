import { XMLParser } from "fast-xml-parser";
import type { Http } from "../lib/http.js";

/**
 * Real figures from arXiv papers, for the paper deep dive and paper stories.
 * A figure is only used when the paper's licence allows reuse in a
 * monetised video (CC BY, CC BY-SA, CC0; CC BY-ND only unmodified).
 * The default arXiv licence (non-exclusive distribution) and every NC
 * licence are refused, so the pipeline never shows a figure it may not use.
 */

export type LicenceUse = "ok" | "ok-unmodified" | "no";

export interface Licence {
  url: string;
  /** Short label for the credit line, e.g. "CC BY 4.0". */
  label: string;
  use: LicenceUse;
}

export interface PaperMeta {
  id: string;
  /** Latest version, e.g. "v2". */
  version: string;
  title: string;
  authors: string;
  licence: Licence;
}

export interface Figure {
  /** "Figure 3" as printed in the paper. */
  label: string;
  caption: string;
  /** Absolute image URL. */
  src: string;
  /** Anchor id in the HTML version, for the reference link. */
  anchor?: string;
}

/** Classify an arXiv licence URL. */
export function classifyLicence(url: string | undefined): Licence {
  const u = (url ?? "").trim().toLowerCase();
  const ver = u.match(/\/(\d\.\d)\/?$/)?.[1] ?? "";
  const cc = (name: string, use: LicenceUse): Licence => ({ url: url!.trim(), label: `CC ${name}${ver ? " " + ver : ""}`, use });
  if (!u) return { url: "", label: "arXiv default licence", use: "no" };
  if (u.includes("publicdomain/zero")) return { url: url!.trim(), label: "CC0 1.0", use: "ok" };
  if (u.includes("creativecommons.org/licenses/")) {
    const kind = u.match(/licenses\/([a-z-]+)\//)?.[1] ?? "";
    if (kind.includes("nc")) return cc(kind.toUpperCase(), "no");
    if (kind === "by") return cc("BY", "ok");
    if (kind === "by-sa") return cc("BY-SA", "ok");
    if (kind === "by-nd") return cc("BY-ND", "ok-unmodified");
  }
  return { url: url!.trim(), label: "arXiv default licence", use: "no" };
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });

/** Parse an OAI-PMH GetRecord response in the arXivRaw format. */
export function parseArxivRaw(body: string, id: string): PaperMeta {
  const doc = xml.parse(body);
  const raw = doc?.["OAI-PMH"]?.GetRecord?.record?.metadata?.arXivRaw;
  if (!raw) throw new Error(`arXiv ${id}: no metadata in OAI response`);
  const versions = ([] as { "@version": string }[]).concat(raw.version ?? []);
  const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
  return {
    id,
    version: versions.at(-1)?.["@version"] ?? "v1",
    title: clean(raw.title),
    authors: clean(raw.authors),
    licence: classifyLicence(raw.license),
  };
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Figures from the paper's HTML version (arxiv.org/html/<id><v>/). Only
 * top-level figures with one image; sub-figure grids are skipped because a
 * single crop would misrepresent them.
 */
export function parseFigures(html: string, base: string): Figure[] {
  const out: Figure[] = [];
  const re = /<figure\b[^>]*class="[^"]*\bltx_figure\b[^"]*"[^>]*>([\s\S]*?)<\/figure>/g;
  for (const m of html.matchAll(re)) {
    const open = m[0].slice(0, m[0].indexOf(">") + 1);
    const inner = m[1]!;
    if (/<figure\b/.test(inner)) continue; // nested sub-figures
    const imgs = [...inner.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)];
    if (imgs.length !== 1) continue;
    const cap = inner.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/)?.[1] ?? "";
    const tag = decode(cap.match(/<span class="ltx_tag[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? "").replace(/[:.]\s*$/, "");
    if (!/^(figure|fig\.?)\s*\d+/i.test(tag)) continue;
    const caption = decode(cap.replace(/<span class="ltx_tag[^"]*">[\s\S]*?<\/span>/, ""));
    const anchor = open.match(/\bid="([^"]+)"/)?.[1];
    out.push({ label: tag.replace(/^(figure|fig\.?)\s*/i, "Figure "), caption, src: new URL(imgs[0]![1]!, base).toString(), ...(anchor ? { anchor } : {}) });
  }
  return out;
}

export const oaiUrl = (id: string) => `https://export.arxiv.org/oai2?verb=GetRecord&identifier=oai:arXiv.org:${id}&metadataPrefix=arXivRaw`;
export const htmlUrl = (id: string, version: string) => `https://arxiv.org/html/${id}${version}/`;

/** First author's surname + "et al.", for a short credit line. */
export function shortAuthors(authors: string): string {
  const list = authors.split(/,| and /).map((s) => s.trim()).filter(Boolean);
  const surname = list[0]?.split(/\s+/).at(-1) ?? "";
  return list.length > 1 ? `${surname} et al.` : surname;
}

/** The credit line shown under a figure. */
export function creditLine(meta: PaperMeta, fig: Figure): string {
  return `${fig.label} · ${shortAuthors(meta.authors)} · arXiv:${meta.id} · ${meta.licence.label}`;
}

export interface PaperFigures {
  meta: PaperMeta;
  /** Empty when the licence does not allow reuse or there is no HTML version. */
  figures: Figure[];
  /** Why no figures were returned, if none were. */
  skipped?: string;
}

/** Look up a paper's licence and, if reuse is allowed, its figures. */
export async function paperFigures(http: Http, id: string): Promise<PaperFigures> {
  const meta = parseArxivRaw(await http.text(oaiUrl(id)), id);
  if (meta.licence.use === "no") return { meta, figures: [], skipped: `licence does not allow reuse (${meta.licence.label})` };
  let html: string;
  try {
    html = await http.text(htmlUrl(id, meta.version));
  } catch {
    return { meta, figures: [], skipped: "no HTML version on arXiv" };
  }
  const figures = parseFigures(html, htmlUrl(id, meta.version));
  return figures.length ? { meta, figures } : { meta, figures: [], skipped: "no single-image figures found" };
}
