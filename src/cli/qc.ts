import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs, promisify } from "node:util";
import { checkCaptions, checkTranslation, type CaptionIssue } from "../qc/captions.js";
import { checkFlashes } from "../qc/flash.js";
import { contactSheets } from "../qc/sheet.js";
import { LOUDNESS_TARGET, loudnessProblems, measureLoudness } from "../voice/audio.js";
import { parseSrt } from "../voice/srt.js";

/**
 * Checks a rendered episode before it goes to YouTube:
 *   1. loudness of the final audio (-14 LUFS, -1 dBTP)
 *   2. photosensitive flashing (fails the run)
 *   3. subtitle reading speed and layout, English and (if present) Turkish
 *   4. contact sheets (one frame every 5 s) for a look by eye
 * Writes video/qc.md. Exit code 1 when a hard rule fails (flashing, or
 * loudness off by more than 2 LU); everything else is a warning.
 */
const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    video: { type: "string" },
    "no-sheets": { type: "boolean", default: false },
  },
});

const run = promisify(execFile);
const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}`;
const video = values.video ?? `${dir}/video/${(await readdir(`${dir}/video`)).filter((f) => f.endsWith(".mp4")).sort()[0] ?? ""}`;
if (!video.endsWith(".mp4") || !existsSync(video)) throw new Error(`No video found in ${dir}/video`);

const report: string[] = [`# QC: ${week}`, "", `Video: \`${video}\``, ""];
const warn = (m: string) => console.log(`::warning::${m}`);
let failed = false;

// 1. Loudness
const loud = await measureLoudness(video);
const lp = loudnessProblems(loud);
report.push("## Loudness", "", `${loud.integrated} LUFS integrated, ${loud.truePeak} dBTP true peak, ${loud.range} LU range (target ${LOUDNESS_TARGET.integrated} LUFS, ≤ ${LOUDNESS_TARGET.truePeak} dBTP).`, "");
for (const p of lp) {
  report.push(`- ⚠️ ${p}`);
  warn(p);
}
if (loudnessProblems(loud, 2).some((p) => p.startsWith("loudness"))) failed = true;
report.push(lp.length ? "" : "✅ OK", "");

// 2. Flashing
const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "default=nw=1:nk=1", video]);
const [num, den] = stdout.trim().split("/").map(Number);
const fps = num && den ? num / den : 30;
console.log(`Checking flashes over every frame at ${fps.toFixed(2)} fps...`);
const flash = await checkFlashes(video, fps);
report.push("## Flashing (WCAG 2.3.1)", "", `${flash.frames} frames. Worst second: ${flash.worst.flashes} flash(es), ${flash.worst.redFlashes} red, at ${flash.worst.at}s (${flash.worst.region}). Limit: 3 a second.`, "");
if (flash.pass) report.push("✅ OK", "");
else {
  failed = true;
  for (const f of flash.failures.slice(0, 20)) {
    const m = `flashing at ${f.at}s: ${f.flashes} flashes, ${f.redFlashes} red in one second (${f.region})`;
    report.push(`- ❌ ${m}`);
    console.log(`::error::${m}`);
  }
  report.push("");
}

// 3. Subtitles
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const listIssues = (title: string, issues: CaptionIssue[]) => {
  report.push(`## ${title}`, "");
  if (!issues.length) return report.push("✅ OK", "");
  const byKind = new Map<string, number>();
  for (const i of issues) byKind.set(i.kind, (byKind.get(i.kind) ?? 0) + 1);
  report.push(`${issues.length} issue(s): ${[...byKind].map(([k, n]) => `${k} ×${n}`).join(", ")}`, "");
  for (const i of issues.slice(0, 25)) report.push(`- ${mmss(i.at)} cue ${i.cue}: ${i.message}`);
  report.push("");
  warn(`${title}: ${issues.length} issue(s), see qc.md`);
};
const srtPath = `${dir}/audio/narration.srt`;
if (existsSync(srtPath)) {
  const en = parseSrt(await readFile(srtPath, "utf8"));
  listIssues("Subtitles (English)", checkCaptions(en));
  const trPath = `${dir}/audio/narration.tr.srt`;
  if (existsSync(trPath)) {
    const tr = parseSrt(await readFile(trPath, "utf8"));
    listIssues("Subtitles (Turkish)", [...checkTranslation(en, tr), ...checkCaptions(tr)]);
  }
}

// 4. Contact sheets
if (!values["no-sheets"]) {
  await contactSheets(video, `${dir}/video/sheet-%02d.jpg`);
  const sheets = (await readdir(`${dir}/video`)).filter((f) => /^sheet-\d+\.jpg$/.test(f));
  report.push("## Contact sheets", "", `${sheets.length} page(s), one frame every 5 s: ${sheets.join(", ")}`, "");
}

report.push(failed ? "**Result: FAIL**" : "**Result: PASS**");
await writeFile(`${dir}/video/qc.md`, report.join("\n") + "\n");
console.log(report.join("\n"));
if (failed) process.exit(1);
