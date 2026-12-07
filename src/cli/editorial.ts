import { readdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { renderEditorial } from "../editorial/report.js";
import { runEditorial } from "../editorial/editorial.js";
import { ClaudeCli } from "../editorial/llm.js";
import { createFetchHttp } from "../lib/http.js";
import { CollectionResult } from "../lib/schema.js";

const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    model: { type: "string", default: process.env.CLAUDE_MODEL ?? "opus" },
    "no-search": { type: "boolean", default: false },
  },
});

const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No collected week in ${values.data}; run npm run collect first`);
const dir = `${values.data}/${week}`;
const collection = CollectionResult.parse(JSON.parse(await readFile(`${dir}/sources.json`, "utf8")));

const llm = new ClaudeCli({ model: values.model, log: (m) => console.log(m) });
const result = await runEditorial({
  llm,
  http: createFetchHttp(),
  collection,
  discover: !values["no-search"],
  log: (m) => console.log(m),
});

await writeFile(`${dir}/editorial.json`, JSON.stringify(result, null, 2));
await writeFile(`${dir}/editorial.md`, renderEditorial(result));
console.log(`\n${result.selection.stories.length} stories → ${dir}/editorial.md (${llm.calls} Claude calls)`);
