import { decodeEntities } from "./text.js";

/** Parse a date string leniently; returns undefined if unparseable. */
export function parseDate(s: string | undefined | null): Date | undefined {
  if (!s) return undefined;
  const d = new Date(String(s).trim());
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const MONTHS = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

/**
 * Find the publication date of an article page. Tries, in order: meta tags,
 * JSON-LD datePublished, the first <time datetime>, the first <time> text,
 * then the first "Mon D, YYYY" in the page.
 */
export function extractPublishedDate(html: string): Date | undefined {
  const patterns: RegExp[] = [
    /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:published_time|datePublished|publish[-_]?date|date|dc\.date)["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished|publish[-_]?date)["']/i,
    /"datePublished"\s*:\s*"([^"]+)"/i,
    /<time[^>]+datetime=["']([^"']+)["']/i,
    /<time[^>]*>\s*([^<]{6,40})<\/time>/i,
    new RegExp(`(${MONTHS}\\s+\\d{1,2},\\s+20\\d{2})`),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    const d = parseDate(m?.[1] ? decodeEntities(m[1]) : undefined);
    if (d && d.getUTCFullYear() > 2000) return d;
  }
  return undefined;
}

/** ISO-8601 week label like "2026-W50" for the given date (UTC). */
export function isoWeekLabel(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface Window {
  since: Date;
  until: Date;
}

export function inWindow(d: Date, w: Window): boolean {
  return d.getTime() >= w.since.getTime() && d.getTime() <= w.until.getTime();
}
