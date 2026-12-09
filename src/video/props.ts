import { existsSync, readFileSync } from "node:fs";
import { EditorialResult } from "../editorial/schema.js";
import { Script } from "../script/schema.js";
import { capEmphasis } from "../script/variety.js";
import type { NarrationTiming } from "../voice/narrate.js";
import { estimateWordTimes } from "../voice/srt.js";
import { LogoRegistry, lucideIcon } from "./logos.js";
import { openOnFrontPage, type EpisodeProps, type LogoData, type SegWord, type SourceInfo } from "./timeline.js";

export interface LoadedEpisode { props: EpisodeProps; audioPath?: string; missingLogos: string[]; estimated: boolean }

/** Timing for a script that has not been voiced yet (previews): words at `wpm`, 0.6 s pauses. */
export function estimatedTiming(script: Script, wpm = 120, gap = 0.6): { timing: NarrationTiming; words: SegWord[] } {
  let t = 0;
  const words: SegWord[] = [];
  const segments = script.segments.map((seg, i) => {
    const d = (seg.words / wpm) * 60;
    for (const w of estimateWordTimes(seg.narration, d)) words.push({ segment: i, text: w.text, start: w.start + t, end: w.end + t });
    const s = { index: i + 1, heading: seg.heading, type: seg.type, start: t, end: t + d, timestamps: "estimated" as const };
    t += d + gap;
    return s;
  });
  return { timing: { week: script.week, engine: "estimate", file: "", duration: t - gap, gapSeconds: gap, segments }, words };
}

/** Everything the video needs, from a week folder (script, editorial, audio). */
export function loadEpisode(dir: string, dateRange?: string): LoadedEpisode {
  const parsed = Script.parse(JSON.parse(readFileSync(`${dir}/script.json`, "utf8")));
  // Terminal beats are off: their code can't be checked against the sources.
  // Older scripts get the same emphasis limits as new ones.
  const loaded = { ...parsed, segments: capEmphasis(parsed.segments.map((s) => ({ ...s, beats: s.beats.filter((b) => b.kind !== "terminal") }))).segments };
  const editorial = existsSync(`${dir}/editorial.json`) ? EditorialResult.parse(JSON.parse(readFileSync(`${dir}/editorial.json`, "utf8"))) : undefined;

  let timing: NarrationTiming, words: SegWord[], estimated = false;
  if (existsSync(`${dir}/audio/timing.json`)) {
    timing = JSON.parse(readFileSync(`${dir}/audio/timing.json`, "utf8")) as NarrationTiming;
    words = existsSync(`${dir}/audio/words.json`)
      ? (JSON.parse(readFileSync(`${dir}/audio/words.json`, "utf8")) as SegWord[])
      : loaded.segments.flatMap((seg, i) => {
          const t = timing.segments[i]!;
          return estimateWordTimes(seg.narration, t.end - t.start).map((w) => ({ segment: i, text: w.text, start: w.start + t.start, end: w.end + t.start }));
        });
  } else {
    ({ timing, words } = estimatedTiming(loaded, loaded.wordsPerMinute));
    estimated = true;
  }

  // Every episode opens on the front page: a cold open is folded into the intro.
  const opened = openOnFrontPage({ script: loaded, timing, words });
  ({ timing, words } = opened);
  const script = opened.script;

  const sources: Record<string, SourceInfo> = {};
  const addSource = (url: string, title: string, sourceName: string, publishedAt?: string, summary?: string) => {
    let domain = url, path = "";
    try { const u = new URL(url); domain = u.hostname.replace(/^www\./, ""); path = u.pathname; } catch { /* keep the raw URL */ }
    sources[url] = { url, title, sourceName, domain, path, ...(publishedAt ? { publishedAt } : {}), ...(summary ? { summary } : {}) };
  };
  for (const r of script.references) addSource(r.url, r.title, r.source);
  if (editorial) for (const it of Object.values(editorial.references)) addSource(it.url, it.title, it.sourceName, it.publishedAt, it.summary);

  // Logos for every entity a beat names and every publisher shown.
  const reg = LogoRegistry.load();
  const names = new Set<string>();
  // Plain labels (flow nodes without an entity): drawn with a monogram, never reported as a missing logo.
  const labels = new Set<string>();
  const icons: Record<string, string> = {};
  for (const seg of script.segments) for (const b of seg.beats) {
    for (const n of b.nodes ?? []) {
      if (n.entity) names.add(n.entity);
      if (n.icon) { const svg = lucideIcon(n.icon); if (svg) icons[n.icon] = svg; }
    }
    for (const s of b.stats ?? []) if (s.entity) names.add(s.entity);
    const c = b.concept;
    for (const n of [b.entity, b.left, b.right, ...(b.bars ?? []).map((x) => x.entity), ...(b.events ?? []).map((x) => x.entity), ...(b.layers ?? []).map((x) => x.entity),
      c?.a?.entity, c?.b?.entity, c?.from, c?.to, c?.service, c?.oldEngine, c?.newEngine]) if (n) names.add(n);
    // Flow nodes are drawn by entity, or by label when they have none.
    if (b.kind === "flow") for (const n of b.nodes ?? []) { names.add(n.entity ?? n.label); if (!n.entity) labels.add(n.label); }
    if (b.sourceUrl && sources[b.sourceUrl]) names.add(sources[b.sourceUrl]!.sourceName);
  }
  // Publishers on the front-page clippings.
  for (const seg of script.segments) {
    const src = seg.references.map((u) => sources[u]).find(Boolean);
    if (src) names.add(src.sourceName);
  }
  const logos: Record<string, LogoData> = {};
  const missingLogos: string[] = [];
  for (const n of names) {
    const l = reg.resolve(n);
    logos[n] = l.kind === "path" ? { kind: "path", path: l.path, viewBox: l.viewBox, title: l.title } : l.kind === "svg" ? { kind: "svg", svg: l.svg, title: l.title, ...(l.color ? { color: true } : {}) } : { kind: "monogram", text: l.text, title: l.title };
    if (l.kind === "monogram" && !labels.has(n)) missingLogos.push(n);
  }

  const audioPath = existsSync(`${dir}/audio/narration.mp3`) ? `${dir}/audio/narration.mp3` : undefined;
  return { props: { script, timing, words, audioFile: "", ...(dateRange ? { dateRange } : {}), sources, logos, icons }, ...(audioPath ? { audioPath } : {}), missingLogos, estimated };
}
