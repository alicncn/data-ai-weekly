import type { EditorialResult, ScoredItem, Section } from "./schema.js";

const SECTION_TITLES: [Section, string][] = [
  ["top-story", "Top stories"],
  ["paper", "Papers"],
  ["model-product", "Models & products"],
  ["data-engineering", "Data engineering corner"],
  ["worth-reading", "Worth reading"],
];

const link = (it: ScoredItem) => `[${it.title.replace(/[[\]]/g, "")}](${it.url})`;
const meta = (it: ScoredItem) => `${it.sourceName}, ${it.publishedAt.slice(0, 10)}${it.sourceId === "web-search" ? ", found by web search" : ""}`;

/** The weekly editorial as Markdown: the episode plan with every reference. */
export function renderEditorial(r: EditorialResult): string {
  const ref = (id: string) => r.references[id]!;
  const sel = r.selection;
  const out: string[] = [];
  out.push(`# Data & AI Weekly · ${r.week}`, "");
  out.push(`${r.since.slice(0, 10)} → ${r.until.slice(0, 10)} · ${r.stats.candidates} candidates (${r.stats.discovered} from web search) · ${sel.stories.length} stories`, "");
  out.push(`**Theme:** ${sel.theme}`, "");
  out.push("## TL;DR", "", ...sel.tldr.map((t) => `- ${t}`));
  for (const [section, title] of SECTION_TITLES) {
    const stories = sel.stories.filter((s) => s.section === section);
    if (!stories.length) continue;
    out.push("", `## ${title}`);
    for (const s of stories) {
      const it = ref(s.id);
      out.push("", `### ${s.headline}`, "", `${link(it)} · ${meta(it)}`, "", s.whyItMatters, "", `**Practical takeaway:** ${s.practicalTakeaway}`);
      if (s.terms.length) out.push("", ...s.terms.map((t) => `- *${t.term}*: ${t.explanation}`));
      if (s.relatedIds.length) out.push("", `Also covered by: ${s.relatedIds.map((id) => `${link(ref(id))} (${ref(id).sourceName})`).join(", ")}`);
    }
  }
  const dd = r.references[sel.deepDive.id];
  if (dd) out.push("", "## Deep dive of the week", "", `${link(dd)} · ${meta(dd)}`, "", sel.deepDive.reason);
  out.push("", "## Runner-ups (screened, not selected)", "");
  const chosen = new Set(Object.keys(r.references));
  for (const it of r.shortlist.filter((i) => !chosen.has(i.id)).slice(0, 15)) {
    out.push(`- ${link(it)} · ${it.sourceName} · score ${it.editorialScore} · ${it.verdict?.reason ?? ""}`);
  }
  out.push("");
  return out.join("\n");
}
