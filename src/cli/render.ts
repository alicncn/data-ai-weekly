import { readdirSync } from "node:fs";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { sfxEvents } from "../audio/events.js";
import { loadAudioConfig, mixEpisode, musicFile, replaceAudio } from "../audio/mix.js";
import { makeSfx } from "../audio/sfx.js";
import { LEAD_IN } from "../video/model.js";
import { totalFramesFor } from "../video/timeline.js";
import { parseArgs } from "node:util";
import { formatClock, FPS } from "../video/model.js";
import { chapterList } from "../publish/package.js";
import { loadEpisode } from "../video/props.js";
import { codeVersion, episodeChunks } from "../video/chunks.js";
import { renderChunked, renderStills, renderVideo } from "../video/render.js";
import { planEpisode, slideCounters } from "../video/timeline.js";

const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    /** Render stills (one per beat by default) instead of the video. */
    stills: { type: "boolean", default: false },
    /** Only these segments' beats, for --stills (comma-separated, 0-based). */
    segments: { type: "string" },
    browser: { type: "string", default: process.env.REMOTION_BROWSER },
    concurrency: { type: "string" },
    /** Render in one pass instead of segment by segment. */
    whole: { type: "boolean", default: false },
    /** Earlier run's week folder (e.g. data/reuse/2026-W50): reuse its unchanged rendered segments. */
    reuse: { type: "string" },
  },
});

const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}`;

const ep = loadEpisode(dir);
const { script } = ep.props;
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const generated = new Date(script.generatedAt);
ep.props.dateRange = `${fmt(new Date(generated.getTime() - 7 * 86_400_000))} – ${fmt(generated)}`;
if (ep.estimated) console.log("No narration found: using estimated timing (preview only).");
if (ep.missingLogos.length) console.log(`::warning::No logo for: ${ep.missingLogos.join(", ")} (shown as monograms; add them to config/entities.yaml)`);

// House rule: nothing on screen may read like a slide counter ("Story 1/3").
const counters = slideCounters(script);
if (counters.length) throw new Error(`Slide-like counters in on-screen text: ${counters.join(" | ")}`);

const plans = planEpisode(ep.props);
const outDir = `${dir}/video`;
await mkdir(outDir, { recursive: true });

// YouTube chapters for the description: first at 0:00, each at least 10 s.
const chapterLines = chapterList(plans, FPS).map((c) => `${formatClock(c.seconds)} ${c.label}`);
await writeFile(`${outDir}/chapters.txt`, chapterLines.join("\n") + "\n");
await writeFile(`${outDir}/logos-missing.txt`, ep.missingLogos.join("\n") + "\n");
console.log(`Chapters:\n${chapterLines.join("\n")}\n`);

const log = (m: string) => console.log(m);
if (values.stills) {
  const keep = values.segments?.split(",").map(Number);
  const frames = plans
    .filter((p) => !keep || keep.includes(p.index))
    .flatMap((p) => p.beats.map((b) => b.from + Math.min(b.durationInFrames - 1, Math.max(40, Math.round(b.durationInFrames * 0.7)))));
  const files = await renderStills({ props: ep.props, browserExecutable: values.browser, frames, outDir: `${outDir}/stills`, log });
  console.log(`Wrote ${files.length} stills to ${outDir}/stills`);
} else {
  if (!ep.audioPath) throw new Error(`Missing ${dir}/audio/narration.mp3`);
  const concurrency = values.concurrency ? Number(values.concurrency) : undefined;
  const outFile = `${outDir}/${week}.mp4`;
  if (values.whole) {
    await renderVideo({ props: ep.props, audioPath: ep.audioPath, browserExecutable: values.browser, outFile, log, concurrency });
  } else {
    const chunks = episodeChunks(ep.props, codeVersion());
    const r = await renderChunked({
      props: ep.props, audioPath: ep.audioPath, browserExecutable: values.browser, outFile, log, concurrency,
      chunks, chunkDir: `${outDir}/chunks`, reuseDirs: values.reuse ? [`${values.reuse}/video/chunks`] : [],
    });
    console.log(`Segments: ${r.rendered} rendered, ${r.reused} reused`);
    // Sound: voice, music bed and effects, mixed and laid under the picture.
    const cfg = loadAudioConfig();
    const music = musicFile(cfg, (d) => readdirSync(d));
    const events = sfxEvents(ep.props);
    const mix = await mixEpisode({
      voice: ep.audioPath, leadIn: LEAD_IN, totalSeconds: totalFramesFor(ep.props.timing) / FPS, music,
      sfx: { files: await makeSfx(`${outDir}/sfx`), events }, cfg, workDir: outDir, out: `${outDir}/mix.mp3`,
    });
    await replaceAudio(outFile, `${outDir}/mix.mp3`);
    console.log(`Sound: ${mix.effects} effects, ${music ? `music ${music}` : "no music"}; ${mix.loudness.integrated} LUFS, peak ${mix.loudness.truePeak} dBTP`);
  }
  console.log(`Wrote ${outDir}/${week}.mp4`);
}
