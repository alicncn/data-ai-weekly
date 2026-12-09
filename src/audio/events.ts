import { FPS } from "../video/model.js";
import { frontPageItems, planEpisode, type EpisodeProps } from "../video/timeline.js";
import type { SfxKind } from "./sfx.js";

/** One sound effect on the episode timeline (seconds from the first frame). */
export interface SfxEvent { at: number; kind: SfxKind; gain: number }

/** Which effect a beat gets when it appears; kinds not listed stay silent. */
const BY_KIND: Partial<Record<string, SfxKind>> = {
  graph: "pop", flow: "pop", stack: "pop", clash: "pop", "model-card": "pop", timeline: "pop",
  stat: "tick", bars: "tick", kinetic: "tick",
  headline: "paper", clipping: "paper", "source-page": "paper", quote: "paper", post: "paper", figure: "paper",
};

/** Effects closer than this to the previous one are dropped, so they never pile up. */
const MIN_GAP = 0.45;

/**
 * Sound effects from the video plan: clippings landing and the highlighter
 * on the front page, a whoosh when a new segment starts, and a soft cue when
 * a beat appears. Timed from the same frames the video uses.
 */
export function sfxEvents(props: Pick<EpisodeProps, "script" | "timing" | "words" | "sources">): SfxEvent[] {
  const plans = planEpisode(props);
  const raw: SfxEvent[] = [];
  const sec = (frame: number) => frame / FPS;
  for (const plan of plans) {
    if (plan.type === "intro") {
      // Clippings drop onto the page one after another (FrontPage: 10 + k*5 frames).
      const items = frontPageItems(props);
      const cards = items.filter((i) => i.size !== "small").length + (items.some((i) => i.size === "small") ? 1 : 0);
      for (let k = 0; k < Math.min(cards, 6); k++) raw.push({ at: sec(plan.from + 16 + k * 5), kind: "paper", gain: 0.7 });
      for (const h of plan.highlights ?? []) raw.push({ at: sec(h.from + 2), kind: "marker", gain: 0.8 });
      continue;
    }
    raw.push({ at: sec(plan.from), kind: "whoosh", gain: 0.8 });
    for (const tb of plan.beats.slice(1)) {
      const kind = BY_KIND[tb.beat.kind];
      if (kind) raw.push({ at: sec(tb.from + 3), kind, gain: kind === "paper" ? 0.6 : 0.75 });
    }
  }
  raw.sort((a, b) => a.at - b.at);
  const out: SfxEvent[] = [];
  for (const e of raw) {
    const last = out.at(-1);
    // Clippings landing are meant to come in quick succession.
    if (last && e.at - last.at < (e.kind === "paper" && last.kind === "paper" ? 0.12 : MIN_GAP)) continue;
    out.push({ ...e, at: Math.round(e.at * 1000) / 1000 });
  }
  return out;
}
