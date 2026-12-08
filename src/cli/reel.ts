import { mkdir } from "node:fs/promises";
import { parseArgs } from "node:util";
import { LogoRegistry } from "../video/logos.js";
import { FPS } from "../video/model.js";
import { loadEpisode } from "../video/props.js";
import { renderStills, renderVideo } from "../video/render.js";
import { REEL_ENTITIES, reelTimeline } from "../video/v2/Reel.js";

/**
 * Render the silent style reel from a week's script and sources (W50 by
 * default): every new scene kind once. No Claude or voice calls.
 */
const { values } = parseArgs({
  options: {
    dir: { type: "string", default: "data/weeks/2026-W50" },
    out: { type: "string", default: "data/reel" },
    stills: { type: "boolean", default: false },
    /** Only these frames, e.g. 0-450 (for checking a part). */
    frames: { type: "string" },
    browser: { type: "string", default: process.env.REMOTION_BROWSER },
    "date-range": { type: "string", default: "1 – 7 December 2026" },
  },
});

const ep = loadEpisode(values.dir!, values["date-range"]);
const reg = LogoRegistry.load();
for (const n of REEL_ENTITIES) {
  if (ep.props.logos[n]) continue;
  const l = reg.resolve(n);
  ep.props.logos[n] = l.kind === "path" ? { kind: "path", path: l.path, viewBox: l.viewBox, title: l.title } : l.kind === "svg" ? { kind: "svg", svg: l.svg, title: l.title, ...(l.color ? { color: true } : {}) } : { kind: "monogram", text: l.text, title: l.title };
}
await mkdir(values.out!, { recursive: true });
const log = (m: string) => console.log(m);
if (values.stills) {
  // One frame per shot, about two thirds in.
  const frames = reelTimeline(FPS).map(({ from, d }) => from + Math.round(d * 0.68));
  const files = await renderStills({ props: ep.props, composition: "StyleReel", browserExecutable: values.browser, frames, outDir: `${values.out}/stills`, log });
  console.log(`Wrote ${files.length} stills to ${values.out}/stills`);
} else {
  await renderVideo({ props: ep.props, composition: "StyleReel", browserExecutable: values.browser, outFile: `${values.out}/style-reel.mp4`, log,
    ...(values.frames ? { frameRange: values.frames.split("-").map(Number) as [number, number] } : {}) });
  console.log(`Wrote ${values.out}/style-reel.mp4`);
}
