import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { collect } from "../collect/collect.js";
import { loadSources } from "../collect/config.js";
import { renderReport } from "../collect/report.js";
import { createFetchHttp } from "../lib/http.js";

const { values } = parseArgs({
  options: {
    until: { type: "string" },
    config: { type: "string", default: "config/sources.yaml" },
    out: { type: "string", default: "data/weeks" },
    only: { type: "string" },
    "no-verify": { type: "boolean", default: false },
  },
});

const config = await loadSources(values.config);
const until = values.until ? new Date(values.until) : new Date();
if (Number.isNaN(until.getTime())) throw new Error(`Bad --until: ${values.until}`);

const result = await collect({
  http: createFetchHttp(),
  config,
  until,
  verifyLinks: !values["no-verify"],
  only: values.only?.split(",").map((s) => s.trim()),
  log: (m) => console.log(m),
});

const dir = `${values.out}/${result.week}`;
await mkdir(dir, { recursive: true });
await writeFile(`${dir}/sources.json`, JSON.stringify(result, null, 2));
await writeFile(`${dir}/report.md`, renderReport(result));

const failed = result.sources.filter((s) => !s.ok);
console.log(`\n${result.items.length} items (${result.items.filter((i) => i.shortlisted).length} shortlisted) → ${dir}/`);
if (failed.length) console.log(`${failed.length} source(s) failed: ${failed.map((f) => f.sourceId).join(", ")}`);
