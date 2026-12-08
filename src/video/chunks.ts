import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { frontPageItems, planEpisode, totalFramesFor, type EpisodeProps, type SegmentPlan } from "./timeline.js";

/**
 * The episode is rendered one segment at a time, and the pieces are joined.
 * Each piece is a frame range of the very same Episode composition, so the
 * joins (the cross-fade into a segment, the front page, the outro) look
 * exactly like a single render. A piece is identified by a key made from
 * everything that can change its pixels, so a piece whose inputs did not
 * change is copied from an earlier run instead of being rendered again.
 *
 * What a piece shows: its own segment, plus the last frames of the segment
 * before it (segments overlap for the cross-fade). Inside a segment every
 * frame is relative to the segment's start, so a segment that moves in time
 * (an earlier story got longer) still has the same key.
 */

export interface Chunk {
  /** Segment index (0-based). */
  index: number;
  heading: string;
  /** Inclusive frame range in the episode. */
  frameRange: [number, number];
  key: string;
}

const hash = (v: unknown) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");

/** A segment plan with every frame number made relative to the segment's start. */
function relative(p: SegmentPlan) {
  const r = (n: number) => n - p.from;
  return {
    ...p,
    from: 0,
    beats: p.beats.map((b) => ({ ...b, from: r(b.from) })),
    overlays: p.overlays.map((b) => ({ ...b, from: r(b.from) })),
    ...(p.highlights ? { highlights: p.highlights.map((h) => ({ ...h, from: r(h.from) })) } : {}),
  };
}

/** Hash of the code and files that draw the video: any change there re-renders every piece. */
export function codeVersion(root = "."): string {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(join(root, d)).sort()) {
      const rel = join(d, name);
      if (statSync(join(root, rel)).isDirectory()) walk(rel);
      else files.push(rel);
    }
  };
  for (const d of ["src/video", "assets"]) {
    try { walk(d); } catch { /* folder missing in tests */ }
  }
  const h = createHash("sha256");
  for (const f of [...files, "package-lock.json"]) {
    try { h.update(f).update(readFileSync(join(root, f))); } catch { /* optional */ }
  }
  return h.digest("hex").slice(0, 16);
}

/** Lookup entries (logos, icons, sources) whose key is mentioned in the given text. */
function mentioned<T>(table: Record<string, T>, text: string): Record<string, T> {
  return Object.fromEntries(Object.entries(table).filter(([k]) => text.includes(k)).sort(([a], [b]) => a.localeCompare(b)));
}

export function episodeChunks(props: EpisodeProps, code: string): Chunk[] {
  const plans = planEpisode(props);
  const total = totalFramesFor(props.timing);
  const segs = props.script.segments;
  return plans.map((plan, i) => {
    const last = i === plans.length - 1;
    const end = last ? total - 1 : plans[i + 1]!.from - 1;
    // The front page (intro, and its last frames in the next piece) shows every story's clipping.
    const front = plan.type === "intro" || (i > 0 && plans[i - 1]!.type === "intro") ? frontPageItems(props) : undefined;
    const parts = [i - 1, i].filter((k) => k >= 0).map((k) => {
      const start = props.timing.segments[k]!.start;
      return {
        plan: relative(plans[k]!),
        segment: segs[k],
        words: props.words.filter((w) => w.segment === k).map((w) => ({ t: w.text, s: +(w.start - start).toFixed(3), e: +(w.end - start).toFixed(3) })),
      };
    });
    const text = JSON.stringify([parts.map((p) => p.segment), front ?? []]);
    const key = hash({
      v: 1,
      code,
      index: i,
      last,
      length: end - plan.from + 1,
      parts,
      week: props.script.week,
      ...(front ? { front, dateRange: props.dateRange } : {}),
      logos: mentioned(props.logos, text),
      icons: mentioned(props.icons, text),
      sources: mentioned(props.sources, text),
    }).slice(0, 24);
    return { index: i, heading: plan.heading, frameRange: [plan.from, end], key };
  });
}
