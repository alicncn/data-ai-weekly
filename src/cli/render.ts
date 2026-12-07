import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { Script } from "../script/schema.js";
import type { NarrationTiming } from "../voice/narrate.js";
import { FPS, buildScenes, chapters, formatClock, type VideoProps } from "../video/model.js";
import { renderStills, renderVideo } from "../video/render.js";

const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    /** Render one still per scene (plus intro/outro) instead of the video. */
    stills: { type: "boolean", default: false },
    browser: { type: "string", default: process.env.REMOTION_BROWSER },
    concurrency: { type: "string" },
  },
});

const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}`;
const script = Script.parse(JSON.parse(await readFile(`${dir}/script.json`, "utf8")));
const timing = JSON.parse(await readFile(`${dir}/audio/timing.json`, "utf8")) as NarrationTiming;
const audioPath = `${dir}/audio/narration.mp3`;

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const generated = new Date(script.generatedAt);
const dateRange = `${fmt(new Date(generated.getTime() - 7 * 86_400_000))} – ${fmt(generated)}`;
const props: VideoProps = { script, timing, audioFile: "", dateRange };

const scenes = buildScenes(script, timing);
const outDir = `${dir}/video`;
await mkdir(outDir, { recursive: true });

// YouTube chapters for the description.
const chapterText = chapters(scenes).map((c) => `${formatClock(c.seconds)} ${c.title}`).join("\n");
await writeFile(`${outDir}/chapters.txt`, chapterText + "\n");
console.log(`Chapters:\n${chapterText}\n`);

const log = (m: string) => console.log(m);
if (values.stills) {
  const frames = scenes.map((s) => s.from + Math.min(s.durationInFrames - 1, Math.round(s.durationInFrames * 0.75)));
  frames.unshift(Math.round(2.5 * FPS));
  const files = await renderStills({ props, browserExecutable: values.browser, frames, outDir: `${outDir}/stills`, log });
  console.log(`Wrote ${files.length} stills to ${outDir}/stills`);
} else {
  if (!existsSync(audioPath)) throw new Error(`Missing ${audioPath}`);
  await renderVideo({
    props, audioPath, browserExecutable: values.browser, outFile: `${outDir}/${week}.mp4`, log,
    concurrency: values.concurrency ? Number(values.concurrency) : undefined,
  });
  console.log(`Wrote ${outDir}/${week}.mp4`);
}
