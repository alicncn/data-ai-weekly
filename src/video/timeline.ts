import type { Beat, Script } from "../script/schema.js";
import type { NarrationTiming } from "../voice/narrate.js";
import { FPS, LEAD_IN, TAIL } from "./model.js";

/**
 * Pure timing and layout for the v2 episode: when each beat starts (its cue
 * word in the voice), how long it stays, and where graph nodes sit. No React
 * here, so it is unit-tested.
 */

export interface SegWord { segment: number; text: string; start: number; end: number }

export interface SourceInfo {
  url: string;
  title: string;
  sourceName: string;
  domain: string;
  path: string;
  publishedAt?: string;
  summary?: string;
}

export type LogoData =
  | { kind: "path"; path: string; viewBox: string; title: string }
  | { kind: "svg"; svg: string; title: string; color?: boolean }
  | { kind: "monogram"; text: string; title: string };

export interface EpisodeProps {
  script: Script;
  timing: NarrationTiming;
  words: SegWord[];
  audioFile: string;
  dateRange?: string;
  sources: Record<string, SourceInfo>;
  /** Keyed by the entity name used in the script. */
  logos: Record<string, LogoData>;
  /** Keyed by the icon word used in the script; inner SVG markup (24x24). */
  icons: Record<string, string>;
}

export interface TimedBeat { beat: Beat; index: number; from: number; durationInFrames: number }

export interface NodeBox { id: string; x: number; y: number; w: number; h: number; card: boolean }
export interface GraphLayout { nodes: Record<string, NodeBox> }

export interface SegmentPlan {
  index: number;
  type: Script["segments"][number]["type"];
  heading: string;
  from: number;
  durationInFrames: number;
  /** Main visuals, back to back. The first one also covers any gap before its cue. */
  beats: TimedBeat[];
  /** Term bubbles drawn over the main visual. */
  overlays: TimedBeat[];
  graph?: GraphLayout;
  /** Intro only: which front-page clipping (by segment index) lights up when. */
  highlights?: { segment: number; from: number }[];
}

/** Segment types that get a clipping on the opening front page. */
export const CLIPPED: readonly string[] = ["story", "paper", "brief", "quick-hits"];

export const TERM_SECONDS = 5;

export const normWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Index of the first word of `cue` in `words`, searching from `from`; -1 if absent. */
export function findCue(words: string[], cue: string, from = 0): number {
  const want = cue.split(/\s+/).map(normWord).filter(Boolean);
  if (!want.length) return -1;
  outer: for (let i = from; i <= words.length - want.length; i++) {
    for (let j = 0; j < want.length; j++) if (words[i + j] !== want[j]) continue outer;
    return i;
  }
  return -1;
}

/** Episodes must stay under 10 minutes: the closing silence shrinks (to 0.8 s at least) to fit. */
export const MAX_SECONDS = 599.5;

export function totalFramesFor(timing: NarrationTiming): number {
  const tail = Math.min(TAIL, Math.max(0.8, MAX_SECONDS - LEAD_IN - timing.duration));
  return Math.floor((LEAD_IN + timing.duration + tail) * FPS);
}

export function planEpisode(p: Pick<EpisodeProps, "script" | "timing" | "words">): SegmentPlan[] {
  const total = totalFramesFor(p.timing);
  const sec = (s: number) => Math.round((LEAD_IN + s) * FPS);

  return p.script.segments.map((seg, i): SegmentPlan => {
    const t = p.timing.segments[i];
    if (!t) throw new Error(`No timing for segment ${i} (${seg.heading})`);
    const next = p.timing.segments[i + 1];
    const from = i === 0 ? 0 : sec(t.start);
    const to = next ? sec(next.start) : total;

    // Cue times from the voice's word timings (or spread over the segment).
    const words = p.words.filter((w) => w.segment === i);
    const tokens = words.map((w) => normWord(w.text));
    let cursor = 0;
    const timed = seg.beats.map((beat, index) => {
      const at = findCue(tokens, beat.cue, cursor);
      let start: number;
      if (at >= 0) {
        cursor = at + 1;
        start = sec(words[at]!.start);
      } else {
        const pos = Math.max(0, seg.narration.toLowerCase().indexOf(beat.cue.toLowerCase()));
        start = Math.round(from + ((to - from) * pos) / Math.max(1, seg.narration.length));
      }
      return { beat, index, start: Math.min(Math.max(start, from), to - 1) };
    });

    // The intro is the front page: its beats only say which clipping to light up.
    const main = seg.type === "intro" ? [] : timed.filter((b) => b.beat.kind !== "term").sort((a, b) => a.start - b.start);
    const beats: TimedBeat[] = [];
    // No section cards: the first visual starts with the segment.
    if (!main.length) beats.push({ beat: { cue: "", kind: "headline" }, index: -1, from, durationInFrames: to - from });
    else main[0]!.start = from;
    main.forEach((b, k) => {
      const end = main[k + 1]?.start ?? to;
      if (end > b.start) beats.push({ beat: b.beat, index: b.index, from: b.start, durationInFrames: end - b.start });
    });

    const overlays = timed
      .filter((b) => b.beat.kind === "term")
      .map((b) => ({ beat: b.beat, index: b.index, from: b.start, durationInFrames: Math.max(1, Math.min(TERM_SECONDS * FPS, to - b.start)) }));

    const graphBeats = seg.beats.filter((b) => b.kind === "graph");
    return {
      index: i, type: seg.type, heading: seg.heading, from, durationInFrames: Math.max(1, to - from), beats, overlays,
      ...(graphBeats.length ? { graph: layoutGraph(graphBeats) } : {}),
      ...(seg.type === "intro" ? { highlights: introHighlights(p.script, timed, from, to) } : {}),
    };
  });
}

/**
 * When each clipping lights up during the intro. An intro beat whose source
 * belongs to a segment highlights that segment's clipping at its cue; without
 * any, the story and paper clippings take turns over the intro.
 */
export function introHighlights(script: Script, timed: { beat: Beat; start: number }[], from: number, to: number) {
  const owner = (url?: string) => script.segments.findIndex((s) => CLIPPED.includes(s.type) && !!url && s.references.includes(url));
  const out = timed.map((t) => ({ segment: owner(t.beat.sourceUrl), from: t.start })).filter((h) => h.segment >= 0);
  if (out.length) return out.sort((a, b) => a.from - b.from);
  const main = script.segments.map((s, k) => ({ s, k })).filter(({ s }) => s.type === "story" || s.type === "paper");
  const span = to - from;
  return main.map(({ k }, j) => ({ segment: k, from: Math.round(from + span * (0.22 + (0.7 * j) / Math.max(1, main.length))) }));
}

/** Forbidden on screen: slide-like counters such as "Story 1/3" or "Part 2 of 5". */
export const SLIDE_COUNTER = /\b(story|part|chapter|section|slide|item|segment)\s*\d+\s*(\/|of)\s*\d+\b/i;

/** Screen text that would read as a slide counter; empty when the episode is clean. */
export function slideCounters(script: Script): string[] {
  const texts = script.segments.flatMap((s) => [s.heading, ...s.beats.flatMap((b) => [b.title, b.highlight, ...(b.nodes ?? []).map((n) => n.label), ...(b.stats ?? []).map((x) => x.label)])]);
  return texts.filter((t): t is string => !!t && SLIDE_COUNTER.test(t));
}

export const PILL = { w: 380, h: 80 };
export const CARD = { w: 460, h: 160 };
const AREA = { x0: 170, x1: 1750, y0: 230, y1: 880 };

/**
 * Layered left-to-right layout of every node a segment's graph beats add, so
 * nodes keep their place as the diagram builds up.
 */
export function layoutGraph(beats: Beat[]): GraphLayout {
  const order: string[] = [];
  const card = new Map<string, boolean>();
  const labelLen = new Map<string, number>();
  const edges: [string, string][] = [];
  for (const b of beats) {
    for (const n of b.nodes ?? []) {
      if (!order.includes(n.id)) order.push(n.id);
      if (n.value) card.set(n.id, true);
      labelLen.set(n.id, Math.max(labelLen.get(n.id) ?? 0, n.label.length, (n.value ?? "").length * 1.4));
    }
    for (const e of b.edges ?? []) edges.push([e.from, e.to]);
  }
  for (const [a, b] of edges) for (const id of [a, b]) if (!order.includes(id)) order.push(id);

  // Longest-path layering; edges that would go backwards in order are ignored (no cycles).
  const layer = new Map(order.map((id) => [id, 0]));
  for (let pass = 0; pass < order.length; pass++) {
    for (const [a, b] of edges) {
      if (order.indexOf(a) >= order.indexOf(b)) continue;
      const want = layer.get(a)! + 1;
      if (layer.get(b)! < want) layer.set(b, want);
    }
  }
  // A graph with no edges reads better as a column per two nodes than one long row.
  if (!edges.length) order.forEach((id, k) => layer.set(id, Math.floor(k / 2)));

  const layers = Math.max(...layer.values()) + 1;
  const nodes: Record<string, NodeBox> = {};
  for (let l = 0; l < layers; l++) {
    const ids = order.filter((id) => layer.get(id) === l);
    const cx = layers === 1 ? (AREA.x0 + AREA.x1) / 2 : AREA.x0 + ((AREA.x1 - AREA.x0) * (l + 0.5)) / layers;
    const rowH = (AREA.y1 - AREA.y0) / Math.max(ids.length, 1);
    ids.forEach((id, k) => {
      // Width fits the label (about 16 px a character at 30 px) plus the badge.
      const base = card.get(id) ? CARD : PILL;
      const size = { w: Math.min(620, Math.max(base.w - 80, Math.round((labelLen.get(id) ?? 10) * 16.5 + 130))), h: base.h };
      const cy = ids.length === 1 ? (AREA.y0 + AREA.y1) / 2 : AREA.y0 + rowH * (k + 0.5);
      nodes[id] = { id, x: Math.round(cx - size.w / 2), y: Math.round(cy - size.h / 2), w: size.w, h: size.h, card: !!card.get(id) };
    });
  }
  return { nodes };
}

/** Graph state when beat `upTo` (index into segment beats) is on screen. */
export function graphState(seg: Script["segments"][number], upTo: number) {
  const nodes: (NonNullable<Beat["nodes"]>[number] & { addedAt: number })[] = [];
  const edges: (NonNullable<Beat["edges"]>[number] & { addedAt: number })[] = [];
  let focus: string | undefined;
  seg.beats.forEach((b, k) => {
    if (k > upTo || b.kind !== "graph") return;
    for (const n of b.nodes ?? []) {
      const at = nodes.findIndex((x) => x.id === n.id);
      if (at >= 0) nodes[at] = { ...nodes[at]!, ...n };
      else nodes.push({ ...n, addedAt: k });
    }
    for (const e of b.edges ?? []) {
      const at = edges.findIndex((x) => x.from === e.from && x.to === e.to);
      if (at >= 0) edges[at] = { ...edges[at]!, ...e, addedAt: k };
      else edges.push({ ...e, addedAt: k });
    }
    focus = b.focus ?? b.nodes?.at(-1)?.id ?? focus;
  });
  return { nodes, edges, focus };
}

export interface FrontItem {
  segment: number;
  size: "lead" | "large" | "medium" | "small";
  kicker: string;
  headline: string;
  summary?: string;
  publisher?: string;
  date?: string;
}

/**
 * The opening front page, from the episode itself: first story leads, the
 * other stories and the paper get their own clippings, briefs and quick hits
 * go in the "Also this week" column.
 */
export function frontPageItems(p: Pick<EpisodeProps, "script" | "sources">): FrontItem[] {
  let stories = 0;
  const kickers: Record<string, string> = { paper: "Research", brief: "Brief", "quick-hits": "Quick hits" };
  return p.script.segments.flatMap((seg, i): FrontItem[] => {
    if (!CLIPPED.includes(seg.type)) return [];
    const src = seg.references.map((u) => p.sources[u]).find(Boolean);
    const size = seg.type === "story" ? (stories++ === 0 ? "lead" : "large") : seg.type === "paper" ? "medium" : "small";
    return [{
      segment: i, size, kicker: seg.type === "story" ? src?.sourceName ?? "Story" : kickers[seg.type]!,
      headline: seg.heading,
      ...(src?.summary ? { summary: src.summary } : {}),
      ...(src?.sourceName ? { publisher: src.sourceName } : {}),
      ...(src?.publishedAt ? { date: src.publishedAt } : {}),
    }];
  });
}

/**
 * House rule: every episode opens on the newspaper front page. A cold open
 * (the hook before the channel intro) is narrated over the front page too:
 * the two segments become one intro scene. Script, timing and word times are
 * merged together so everything after keeps lining up.
 */
export function openOnFrontPage<T extends Pick<EpisodeProps, "script" | "timing" | "words">>(p: T): T {
  const [first, second] = p.script.segments;
  if (first?.type !== "cold-open" || second?.type !== "intro") return p;
  const merged = {
    ...second,
    narration: `${first.narration} ${second.narration}`,
    beats: [...first.beats, ...second.beats],
    terms: [...first.terms, ...second.terms],
    references: [...new Set([...first.references, ...second.references])],
    storyIds: [...new Set([...first.storyIds, ...second.storyIds])],
    words: first.words + second.words,
    estimatedSeconds: first.estimatedSeconds + second.estimatedSeconds,
  };
  const [t0, t1, ...rest] = p.timing.segments;
  const timing = {
    ...p.timing,
    segments: [
      { ...t1!, start: t0!.start, end: t1!.end, index: 1 },
      ...rest.map((t, k) => ({ ...t, index: k + 2 })),
    ],
  };
  const words = p.words.map((w) => ({ ...w, segment: Math.max(0, w.segment - 1) }));
  return { ...p, script: { ...p.script, segments: [merged, ...p.script.segments.slice(2)] }, timing, words };
}
