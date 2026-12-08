import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ClaudeCli } from "../editorial/llm.js";
import { translateToTurkish } from "../subs/translate.js";
import { parseSrt, toSrt } from "../voice/srt.js";

/** Turkish subtitles: <week>/audio/narration.srt → narration.tr.srt (uploaded to YouTube as a second track). */
const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    model: { type: "string", default: process.env.CLAUDE_SUBTITLE_MODEL ?? "sonnet" },
  },
});

const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}/audio`;
if (!existsSync(`${dir}/narration.srt`)) throw new Error(`No ${dir}/narration.srt; run narrate first`);

const master = parseSrt(await readFile(`${dir}/narration.srt`, "utf8"));
const llm = new ClaudeCli({ model: values.model, timeoutMs: 20 * 60_000, log: (m) => console.log(m) });
console.log(`Translating ${master.length} cues to Turkish (${values.model})...`);
const { cues, issues, calls } = await translateToTurkish(llm, master, (m) => console.log(m));
await writeFile(`${dir}/narration.tr.srt`, toSrt(cues));
console.log(`Wrote ${dir}/narration.tr.srt (${cues.length} cues, ${calls} Claude call(s)).`);
if (issues.length) {
  console.log(`::warning::Turkish subtitles: ${issues.length} issue(s)`);
  for (const i of issues.slice(0, 20)) console.log(`  cue ${i.cue} (${i.kind}): ${i.message}`);
}
if (issues.some((i) => i.kind === "order" || i.kind === "empty")) process.exit(1);
