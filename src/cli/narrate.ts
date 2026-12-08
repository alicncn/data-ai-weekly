import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { Script } from "../script/schema.js";
import { FishAudio, resolveVoiceId } from "../voice/fishAudio.js";
import { narrate } from "../voice/narrate.js";
import { loadLexicon } from "../voice/pronounce.js";

const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    voice: { type: "string", default: process.env.FISH_VOICE ?? "data-ai-weekly" },
    model: { type: "string", default: process.env.FISH_MODEL ?? "s3-pro" },
    speed: { type: "string", default: "1" },
    /** Voice only these segments (comma-separated, 0-based) into <week>-sample, for a cheap test. */
    segments: { type: "string" },
  },
});

const apiKey = process.env.FISH_API_KEY?.trim();
if (!apiKey) throw new Error("FISH_API_KEY is not set");
const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
let dir = `${values.data}/${week}`;
let script = Script.parse(JSON.parse(await readFile(`${dir}/script.json`, "utf8")));
if (values.segments) {
  const keep = values.segments.split(",").map((x) => Number(x.trim()));
  const sample = `${dir}-sample`;
  await mkdir(sample, { recursive: true });
  script = { ...script, segments: script.segments.filter((_, i) => keep.includes(i)) };
  await writeFile(`${sample}/script.json`, JSON.stringify(script, null, 2));
  if (existsSync(`${dir}/editorial.json`)) await copyFile(`${dir}/editorial.json`, `${sample}/editorial.json`);
  console.log(`Sample: segments ${keep.join(", ")} → ${sample}`);
  dir = sample;
}

const voiceId = await resolveVoiceId(apiKey, values.voice);
console.log(`Voice "${values.voice}" → ${voiceId} (model ${values.model})`);
const timing = await narrate({
  script,
  tts: new FishAudio({ apiKey, voiceId, model: values.model, speed: Number(values.speed) }),
  outDir: `${dir}/audio`,
  lexicon: loadLexicon(),
  log: (m) => console.log(m),
});

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
console.log(`\nNarration: ${mmss(timing.duration)} (${timing.segments.filter((s) => s.timestamps === "estimated").length} segment(s) with estimated word times)`);
for (const s of timing.segments) console.log(`  ${mmss(s.start)}  ${s.heading}`);
console.log(`\nNames to listen to (not on config/pronunciations.yaml):\n${(await readFile(`${dir}/audio/names.txt`, "utf8")).split("\n").filter((l) => l && !l.startsWith("#")).map((l) => `  ${l}`).join("\n") || "  none"}`);
if (timing.duration < 540 || timing.duration > 600) {
  console.log(`::warning::Narration is ${mmss(timing.duration)}; the target is 9:00-10:00. Adjust --speed or the script's words-per-minute.`);
}
