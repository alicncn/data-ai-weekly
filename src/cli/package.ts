import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { parseArgs, promisify } from "node:util";
import { buildDescription, chapterList, checkChapters, checkDescription, checkThumbText, checkTitle, chooseTitle, parseChapters, thumbText } from "../publish/package.js";
import { LogoRegistry } from "../video/logos.js";
import { FPS } from "../video/model.js";
import { loadEpisode } from "../video/props.js";
import { renderThumbnail } from "../video/render.js";
import type { LogoData } from "../video/timeline.js";
import { planEpisode } from "../video/timeline.js";

/**
 * The YouTube package for a week, without rendering the episode:
 * video/title.txt, description.txt, thumbnail.jpg (+ a 320 px check copy)
 * and package.md (title options with scores, and every check).
 */
const { values } = parseArgs({
  options: {
    week: { type: "string" },
    data: { type: "string", default: "data/weeks" },
    browser: { type: "string", default: process.env.REMOTION_BROWSER },
    "no-thumbnail": { type: "boolean", default: false },
    disclosure: { type: "string", default: "Narrated with an AI clone of the host's own voice (Fish Audio). Sources were collected and summarised with AI help and checked against the links above." },
  },
});

const run = promisify(execFile);
const week = values.week ?? (await readdir(values.data)).filter((d) => /^\d{4}-W\d{2}$/.test(d)).sort().at(-1);
if (!week) throw new Error(`No week in ${values.data}`);
const dir = `${values.data}/${week}`;
const outDir = `${dir}/video`;
await mkdir(outDir, { recursive: true });

const ep = loadEpisode(dir);
const script = ep.props.script;
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const generated = new Date(script.generatedAt);
const dateRange = `${fmt(new Date(generated.getTime() - 7 * 86_400_000))} – ${fmt(generated)}`;

const report: string[] = [`# YouTube package: ${week}`, ""];
const problems: string[] = [];
const section = (title: string, issues: string[]) => {
  report.push(`## ${title}`, "", ...(issues.length ? issues.map((i) => `- ⚠️ ${i}`) : ["✅ OK"]), "");
  problems.push(...issues);
};

// Title
const title = chooseTitle(script);
await writeFile(`${outDir}/title.txt`, title + "\n");
report.push(`**Title:** ${title}`, "");
const opts = script.packaging?.titles ?? [];
if (opts.length) {
  report.push("| Title option | Curiosity | Clarity | Honesty |", "|---|---|---|---|", ...opts.map((o) => `| ${o.title === title ? `**${o.title}**` : o.title} | ${o.curiosity} | ${o.clarity} | ${o.honesty} |`), "");
} else report.push("_This script has no title options (written before packaging was added)._", "");
section("Title check", checkTitle(title));

// Description
const chapters = existsSync(`${outDir}/chapters.txt`) ? parseChapters(await readFile(`${outDir}/chapters.txt`, "utf8")) : chapterList(planEpisode(ep.props), FPS);
const description = buildDescription({ ...script, title }, chapters, { dateRange, disclosure: values.disclosure || undefined });
await writeFile(`${outDir}/description.txt`, description);
section("Description check", [...checkChapters(chapters), ...checkDescription(description, script)]);
if (ep.estimated) report.push("_No narration yet: chapter times are estimated._", "");

// Thumbnail
const text = thumbText(script);
const thumbIssues = checkThumbText(text);
if (!values["no-thumbnail"]) {
  const reg = LogoRegistry.load();
  const logos: LogoData[] = text.entities.map((n) => {
    const l = reg.resolve(n);
    if (l.kind === "monogram") thumbIssues.push(`no logo for "${n}" (shown as a monogram; add it to config/entities.yaml)`);
    return l.kind === "path" ? { kind: "path", path: l.path, viewBox: l.viewBox, title: l.title } : l.kind === "svg" ? { kind: "svg", svg: l.svg, title: l.title, ...(l.color ? { color: true } : {}) } : { kind: "monogram", text: l.text, title: l.title };
  });
  const png = `${outDir}/thumbnail.png`;
  const [y, w] = week.split("-");
  await renderThumbnail({ props: { lines: text.lines, logos, week: `${y} · ${w}` }, outFile: png, browserExecutable: values.browser });
  await run("ffmpeg", ["-y", "-v", "error", "-i", png, "-q:v", "2", `${outDir}/thumbnail.jpg`]);
  await run("ffmpeg", ["-y", "-v", "error", "-i", png, "-vf", "scale=320:180:flags=area", `${outDir}/thumbnail-small.png`]);
  const size = (await stat(`${outDir}/thumbnail.jpg`)).size;
  if (size > 2 * 1024 * 1024) thumbIssues.push(`thumbnail.jpg is ${(size / 1048576).toFixed(1)} MB (YouTube max 2 MB)`);
  report.push(`**Thumbnail:** ${text.lines.map((l) => (l.accent ? `[${l.text}]` : l.text)).join(" / ")} · logos: ${text.entities.join(", ") || "none"}`, "", "Look at `thumbnail-small.png`: that is its size in a phone's feed.", "");
}
section("Thumbnail check", thumbIssues);

report.push(problems.length ? `**${problems.length} thing(s) to look at before publishing.**` : "**Ready to upload.**");
await writeFile(`${outDir}/package.md`, report.join("\n") + "\n");
console.log(report.join("\n"));
for (const p of problems) console.log(`::warning::${p}`);
