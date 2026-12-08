import type { Script } from "../script/schema.js";
import type { NarrationTiming } from "../voice/narrate.js";

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
/** Silence before the narration starts and after it ends. */
export const LEAD_IN = 0.5;
export const TAIL = 2.5;

export interface VideoProps {
  script: Script;
  timing: NarrationTiming;
  /** File name of the narration inside the bundle's public folder. */
  audioFile: string;
  /** e.g. "1–7 December 2026"; optional. */
  dateRange?: string;
}

export interface SceneSource { n: number; source: string; title: string }
export interface SceneTerm { term: string; explanation: string; at: number }
export interface SceneBullet { text: string; at: number }

export interface Scene {
  index: number;
  type: Script["segments"][number]["type"];
  heading: string;
  /** Section label, e.g. "Story 3 of 9". */
  label: string;
  /** Frames, relative to the video start. */
  from: number;
  durationInFrames: number;
  bullets: SceneBullet[];
  terms: SceneTerm[];
  sources: SceneSource[];
}

export interface Chapter { title: string; from: number; seconds: number }

export function totalFrames(timing: NarrationTiming): number {
  return Math.ceil((LEAD_IN + timing.duration + TAIL) * FPS);
}

/** Frames (relative to the scene) at which the i-th of n items appears. */
export function revealAt(i: number, n: number, durationInFrames: number, start = 0.1, end = 0.7): number {
  if (n <= 1) return Math.round(durationInFrames * start);
  return Math.round(durationInFrames * (start + ((end - start) * i) / (n - 1)));
}

/** Turn a script and its narration timing into timed scenes. */
export function buildScenes(script: Script, timing: NarrationTiming): Scene[] {
  const total = totalFrames(timing);
  const refByUrl = new Map(script.references.map((r) => [r.url, r]));
  const storyCount = script.segments.filter((s) => s.type === "story").length;
  const LABELS: Record<string, string> = { "cold-open": "This week", brief: "Brief", "quick-hits": "Quick hits", paper: "Paper" };
  let storyNo = 0;
  const scenes = script.segments.map((seg, i): Scene => {
    const t = timing.segments[i];
    if (!t) throw new Error(`No timing for segment ${i} (${seg.heading})`);
    const next = timing.segments[i + 1];
    // A scene starts with its audio and lasts until the next one begins.
    const from = i === 0 ? 0 : Math.round((LEAD_IN + t.start) * FPS);
    const to = next ? Math.round((LEAD_IN + next.start) * FPS) : total;
    const durationInFrames = Math.max(1, to - from);
    if (seg.type === "story") storyNo++;
    const label =
      seg.type === "intro" ? "This week" :
      seg.type === "outro" ? "Wrap-up" :
      seg.type === "story" ? `Story ${storyNo} of ${storyCount}` :
      LABELS[seg.type] ?? seg.type;
    const seen = new Set<number>();
    const sources: SceneSource[] = [];
    for (const url of seg.references) {
      const r = refByUrl.get(url);
      if (r && !seen.has(r.n)) { seen.add(r.n); sources.push({ n: r.n, source: r.source, title: r.title }); }
    }
    // Placeholder until the v2 scene renderer: headline-like beats as bullets.
    const texts = seg.beats.flatMap((b) => (b.kind === "headline" && b.title ? [b.title] : [])).slice(0, 3);
    const bullets = texts.map((text, j, arr) => ({ text, at: revealAt(j, arr.length, durationInFrames, 0.08, 0.6) }));
    const terms = seg.terms.slice(0, 2).map((t2, j, arr) => ({ ...t2, at: revealAt(j, arr.length, durationInFrames, 0.2, 0.55) }));
    return { index: i, type: seg.type, heading: seg.heading, label, from, durationInFrames, bullets, terms, sources };
  });
  return scenes;
}

/** YouTube chapter list ("0:00 Intro" lines need the first at 0:00, each ≥10 s). */
export function chapters(scenes: Scene[]): Chapter[] {
  return scenes.map((s) => ({ title: s.type === "intro" ? "Intro" : s.heading, from: s.from, seconds: Math.floor(s.from / FPS) }));
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
