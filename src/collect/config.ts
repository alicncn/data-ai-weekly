import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { SourcesFile } from "../lib/schema.js";

export async function loadSources(path = "config/sources.yaml"): Promise<SourcesFile> {
  const raw = YAML.parse(await readFile(path, "utf8"));
  const parsed = SourcesFile.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid ${path}:\n${parsed.error.message}`);
  const ids = new Set<string>();
  for (const s of parsed.data.sources) {
    if (ids.has(s.id)) throw new Error(`Duplicate source id in ${path}: ${s.id}`);
    ids.add(s.id);
  }
  return parsed.data;
}
