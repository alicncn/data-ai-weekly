import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { parseArgs } from "node:util";
import { createFetchHttp } from "../lib/http.js";
import { creditLine, paperFigures } from "../visuals/arxiv.js";

/**
 * Download reusable figures of arXiv papers (licence checked) into
 * <out>/<id>/ with a manifest.json holding captions and credit lines.
 *
 *   npx tsx src/cli/figures.ts --ids 2401.04088,2412.19437 --out data/weeks/2026-W50/figures
 */
const { values } = parseArgs({
  options: {
    ids: { type: "string" },
    out: { type: "string", default: "data/figures" },
    max: { type: "string", default: "6" },
  },
});
if (!values.ids) {
  console.error("Usage: figures --ids <arxiv id,...> [--out dir] [--max per paper]");
  process.exit(1);
}

const http = createFetchHttp();
const max = Number(values.max);
for (const id of values.ids.split(",").map((s) => s.trim()).filter(Boolean)) {
  try {
    const res = await paperFigures(http, id);
    const dir = join(values.out!, id);
    await mkdir(dir, { recursive: true });
    const saved = [];
    for (const [i, fig] of res.figures.slice(0, max).entries()) {
      const r = await fetch(fig.src, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) continue;
      const file = `figure-${i + 1}${extname(new URL(fig.src).pathname) || ".png"}`;
      await writeFile(join(dir, file), Buffer.from(await r.arrayBuffer()));
      saved.push({ ...fig, file, credit: creditLine(res.meta, fig) });
    }
    await writeFile(join(dir, "manifest.json"), JSON.stringify({ meta: res.meta, figures: saved, ...(res.skipped ? { skipped: res.skipped } : {}) }, null, 2));
    console.log(`${id}: ${res.meta.licence.label} → ${saved.length} figure(s)${res.skipped ? ` (${res.skipped})` : ""}`);
  } catch (err) {
    console.log(`${id}: failed (${(err as Error).message})`);
  }
}
