import type { CollectionResult, Item } from "../lib/schema.js";

const CATEGORY_TITLES: Record<Item["category"], string> = {
  papers: "Papers",
  newsletters: "Newsletters & blogs",
  labs: "AI lab announcements",
  "data-engineering": "Data engineering",
  community: "Community picks (HN / Reddit)",
};

function signalText(it: Item): string {
  const s = it.signals;
  const parts: string[] = [];
  if (s.hfUpvotes) parts.push(`HF ▲${s.hfUpvotes}`);
  if (s.hnPoints) parts.push(s.hnUrl ? `[HN ${s.hnPoints}pts](${s.hnUrl})` : `HN ${s.hnPoints}pts`);
  if (s.redditScore) parts.push(s.redditUrl ? `[r/ML ${s.redditScore}](${s.redditUrl})` : `r/ML ${s.redditScore}`);
  if (it.alsoSeenIn.length) parts.push(`also in: ${it.alsoSeenIn.join(", ")}`);
  if (it.linkStatus === "bot-blocked") parts.push("⚠ link blocks bots, check manually");
  return parts.join(" · ");
}

function esc(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\s+/g, " ");
}

/** Human-readable weekly report (Markdown). */
export function renderReport(r: CollectionResult): string {
  const short = r.items.filter((i) => i.shortlisted);
  const lines: string[] = [];
  lines.push(`# Data & AI Weekly · ${r.week}`);
  lines.push("");
  lines.push(`Window: ${r.since.slice(0, 10)} → ${r.until.slice(0, 10)} · ${r.items.length} items found · ${short.length} shortlisted`);
  lines.push("");
  lines.push("## Top 20");
  lines.push("");
  lines.push("| # | Score | Title | Source | Signals |");
  lines.push("|---|---|---|---|---|");
  short.slice(0, 20).forEach((it, i) => {
    lines.push(`| ${i + 1} | ${it.score} | [${esc(it.title)}](${it.url}) | ${esc(it.sourceName)} | ${esc(signalText(it))} |`);
  });
  for (const cat of Object.keys(CATEGORY_TITLES) as Item["category"][]) {
    const rows = short.filter((i) => i.category === cat);
    if (!rows.length) continue;
    lines.push("");
    lines.push(`## ${CATEGORY_TITLES[cat]}`);
    lines.push("");
    for (const it of rows) {
      const sig = signalText(it);
      lines.push(`- **[${esc(it.title)}](${it.url})** · ${esc(it.sourceName)} · ${it.publishedAt.slice(0, 10)} · score ${it.score}${sig ? ` · ${sig}` : ""}`);
    }
  }
  lines.push("");
  lines.push("## Source health");
  lines.push("");
  lines.push("| Source | Status | Fetched | In window | Note |");
  lines.push("|---|---|---|---|---|");
  for (const s of r.sources) {
    lines.push(`| ${s.sourceId} | ${s.ok ? "✅" : "❌"} | ${s.fetched} | ${s.inWindow} | ${esc(s.error ?? "")} |`);
  }
  const drops = r.dropped.filter((d) => !d.reason.endsWith("outside window"));
  if (drops.length) {
    lines.push("");
    lines.push(`## Dropped (${drops.length})`);
    lines.push("");
    for (const d of drops.slice(0, 50)) lines.push(`- ${esc(d.title)} (${d.url}): ${d.reason}`);
  }
  lines.push("");
  return lines.join("\n");
}
