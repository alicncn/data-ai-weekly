import { readdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ClaudeCli } from "../editorial/llm.js";
import { EditorialResult } from "../editorial/schema.js";
import { renderScript } from "../script/report.js";
import { planArxivIds, writeScript } from "../script/script.js";
import { createFetchHttp } from "../lib/http.js";
import { figureSets } from "../visuals/arxiv.js";

const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    model: { type: "string", default: process.env.CLAUDE_MODEL ?? "opus" },
    wpm: { type: "string", default: process.env.NARRATION_WPM ?? "120" },
  },
});

const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}`;
const editorial = EditorialResult.parse(JSON.parse(await readFile(`${dir}/editorial.json`, "utf8")));

// The v2 script (narration plus visual beats) is a long answer: allow 30 min.
const llm = new ClaudeCli({ model: values.model, timeoutMs: 30 * 60_000, log: (m) => console.log(m) });
// Real paper figures the script may show (only papers whose licence allows reuse).
const figures = await figureSets(createFetchHttp(), planArxivIds(editorial), { log: (m) => console.log(m) });
const script = await writeScript({ llm, editorial, wordsPerMinute: Number(values.wpm), figures, log: (m) => console.log(m) });

await writeFile(`${dir}/script.json`, JSON.stringify(script, null, 2));
await writeFile(`${dir}/script.md`, renderScript(script));
console.log(`\n${script.totalWords} words, ~${Math.round(script.estimatedSeconds / 6) / 10} min → ${dir}/script.md (${llm.calls} Claude calls)`);
if (script.warnings.length) console.log(`Warnings:\n- ${script.warnings.join("\n- ")}`);
