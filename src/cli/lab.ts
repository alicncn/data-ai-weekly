import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { FPS } from "../video/model.js";
import { SHOTS } from "../video/lab/shots.js";
import type { FigureSceneProps } from "../video/v2/FigureScene.js";

/**
 * Render the variety lab preview (free, code-drawn visuals).
 *
 *   npx tsx src/cli/lab.ts                       # placeholder figure
 *   npx tsx src/cli/lab.ts --figures data/figures/2401.04088 --stills
 */
const { values } = parseArgs({
  options: {
    out: { type: "string", default: "data/lab" },
    figures: { type: "string" },
    stills: { type: "boolean", default: false },
    browser: { type: "string", default: process.env.REMOTION_BROWSER },
  },
});

const publicDir = await mkdtemp(join(tmpdir(), "daw-lab-"));
let figure: FigureSceneProps;
if (values.figures) {
  const m = JSON.parse(await readFile(join(values.figures, "manifest.json"), "utf8"));
  const f = m.figures[0];
  if (!f) throw new Error(`No reusable figure in ${values.figures} (${m.skipped ?? "empty"})`);
  await copyFile(join(values.figures, f.file), join(publicDir, basename(f.file)));
  figure = { src: basename(f.file), label: f.label, credit: f.credit, caption: m.meta.title, unmodified: m.meta.licence.use === "ok-unmodified" };
} else {
  // A neutral stand-in chart, clearly labelled, for trying the scene offline.
  const bars = [0.42, 0.55, 0.61, 0.74, 0.79, 0.88];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="#fff"/>
<g font-family="Georgia, serif" fill="#222"><text x="800" y="70" font-size="40" text-anchor="middle">Placeholder figure (real episodes use the paper's own figure)</text>
<line x1="160" y1="780" x2="1500" y2="780" stroke="#222" stroke-width="3"/><line x1="160" y1="140" x2="160" y2="780" stroke="#222" stroke-width="3"/>
${bars.map((b, i) => `<rect x="${230 + i * 210}" y="${780 - b * 600}" width="120" height="${b * 600}" fill="${i === 5 ? "#c0392b" : "#4a6fa5"}"/><text x="${290 + i * 210}" y="830" font-size="30" text-anchor="middle">M${i + 1}</text>`).join("")}
<text x="70" y="460" font-size="32" transform="rotate(-90 70 460)" text-anchor="middle">accuracy</text></g></svg>`;
  await writeFile(join(publicDir, "placeholder.svg"), svg);
  figure = { src: "placeholder.svg", label: "Figure 2", caption: "Where the gain comes from", credit: "Placeholder · real episodes: Figure n · Authors et al. · arXiv:id · CC BY 4.0", focus: { x: 0.56, y: 0.22, w: 0.4, h: 0.66 }, focusAt: 70 };
}

if (!values.browser) await ensureBrowser();
const serveUrl = await bundle({
  entryPoint: resolve("src/video/lab/index.ts"),
  publicDir,
  webpackOverride: (config) => ({ ...config, resolve: { ...config.resolve, extensionAlias: { ".js": [".tsx", ".ts", ".js"] } } }),
});
const inputProps = { figure } as unknown as Record<string, unknown>;
const composition = await selectComposition({ serveUrl, id: "Lab", inputProps, browserExecutable: values.browser });
await mkdir(values.out!, { recursive: true });
const chromiumOptions = { gl: (process.env.REMOTION_GL as "swangle" | undefined) ?? "swangle" };
if (values.stills) {
  let from = 0;
  for (const s of SHOTS) {
    const d = Math.round(s.d * FPS);
    const frame = from + Math.round(d * 0.75);
    from += d;
    const output = join(values.out!, `${s.id}.png`);
    await renderStill({ serveUrl, composition, inputProps, frame, output, browserExecutable: values.browser, chromiumOptions });
    console.log(`Wrote ${output}`);
  }
} else {
  const outputLocation = join(values.out!, "lab.mp4");
  await renderMedia({ serveUrl, composition, inputProps, codec: "h264", crf: 18, outputLocation, browserExecutable: values.browser, concurrency: 2, chromiumOptions });
  console.log(`Wrote ${outputLocation}`);
}
