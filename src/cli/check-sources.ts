import { parseArgs } from "node:util";
import { loadSources } from "../collect/config.js";
import { FETCHERS } from "../collect/fetchers/index.js";
import { createFetchHttp } from "../lib/http.js";

/** Quick health check: does every enabled source return items, and how fresh are they? */
const { values } = parseArgs({ options: { config: { type: "string", default: "config/sources.yaml" } } });
const config = await loadSources(values.config);
const http = createFetchHttp({ retries: 1 });
const until = new Date();
const window = { since: new Date(until.getTime() - config.window.days * 86_400_000), until };

let bad = 0;
for (const s of config.sources.filter((x) => x.enabled)) {
  try {
    const items = await FETCHERS[s.kind](s, { http, window, log: () => {} });
    const dated = items.filter((i) => i.publishedAt).map((i) => i.publishedAt!.getTime());
    const newest = dated.length ? new Date(Math.max(...dated)).toISOString().slice(0, 10) : "no dates";
    const flag = items.length === 0 || dated.length === 0 ? "⚠" : "✓";
    if (flag === "⚠") bad++;
    console.log(`${flag} ${s.id.padEnd(28)} ${String(items.length).padStart(4)} items, newest ${newest}`);
  } catch (err) {
    bad++;
    console.log(`✗ ${s.id.padEnd(28)} ${(err as Error).message}`);
  }
}
console.log(bad ? `\n${bad} source(s) need attention.` : "\nAll sources healthy.");
process.exitCode = bad ? 1 : 0;
