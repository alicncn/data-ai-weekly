import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

/**
 * Logo and icon lookup, done in Node before rendering so the video bundle
 * only carries the few SVGs an episode uses.
 */

export type Logo =
  | { kind: "path"; path: string; viewBox: string; title: string; source: string }
  | { kind: "svg"; svg: string; title: string; source: string; color?: boolean }
  | { kind: "monogram"; text: string; title: string; source: "fallback" };

/** color: an official multi-colour icon (e.g. an AWS service tile) shown as is, not flattened to one colour. */
const Entity = z.object({ name: z.string(), aliases: z.array(z.string()).default([]), logo: z.string(), color: z.boolean().default(false) });
const EntitiesFile = z.object({ entities: z.array(Entity) });
type Entity = z.infer<typeof Entity>;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

interface SimpleIcon { title: string; slug: string; path: string }
let siCache: SimpleIcon[] | undefined;
function simpleIcons(): SimpleIcon[] {
  if (!siCache) {
    const require = createRequire(import.meta.url);
    siCache = Object.values(require("simple-icons") as Record<string, SimpleIcon>).filter((i) => i && typeof i.path === "string");
  }
  return siCache;
}

export function monogram(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s.-]/gu, "").split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0]!.slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]!.toUpperCase()).join("");
}

/** Strip scripts and event handlers from a repo SVG before inlining it. */
export function safeSvg(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .trim();
}

export class LogoRegistry {
  private readonly byName = new Map<string, Entity>();
  constructor(private readonly entities: Entity[], private readonly root = ".") {
    for (const e of entities) for (const n of [e.name, ...e.aliases]) this.byName.set(norm(n), e);
  }

  static load(file = "config/entities.yaml", root = "."): LogoRegistry {
    return new LogoRegistry(EntitiesFile.parse(parse(readFileSync(file, "utf8"))).entities, root);
  }

  /**
   * Entity for a name, also when the script adds a version or a note:
   * "Athena v3" and "S3 Tables (Iceberg)" find Amazon Athena and Amazon S3 Tables.
   */
  private find(name: string): Entity | undefined {
    const tries = [name, name.replace(/\s*\([^)]*\)\s*/g, " ").trim(), name.replace(/\s+v?\d+(\.\d+)*\s*$/i, "").trim()];
    for (const t of tries) {
      const e = this.byName.get(norm(t));
      if (e) return e;
    }
    return undefined;
  }

  /** Logo for a name as written in a script; never throws. */
  resolve(name: string, depth = 0): Logo {
    const entity = this.find(name);
    if (entity && depth < 3) {
      const [scheme, ref = ""] = entity.logo.split(/:(.*)/s);
      if (scheme === "same-as") {
        const parent = this.resolve(ref, depth + 1);
        return parent.kind === "monogram" ? { ...parent, text: monogram(entity.name), title: entity.name } : { ...parent, title: entity.name };
      }
      if (scheme === "si") {
        const icon = simpleIcons().find((i) => i.slug === ref);
        if (icon) return { kind: "path", path: icon.path, viewBox: "0 0 24 24", title: entity.name, source: `simple-icons:${ref}` };
      }
      if (scheme === "file") {
        const file = join(this.root, ref);
        if (existsSync(file)) return { kind: "svg", svg: safeSvg(readFileSync(file, "utf8")), title: entity.name, source: ref, ...(entity.color ? { color: true } : {}) };
      }
      return { kind: "monogram", text: monogram(entity.name), title: entity.name, source: "fallback" };
    }
    const icon = simpleIcons().find((i) => norm(i.title) === norm(name));
    if (icon) return { kind: "path", path: icon.path, viewBox: "0 0 24 24", title: name, source: `simple-icons:${icon.slug}` };
    return { kind: "monogram", text: monogram(name), title: name, source: "fallback" };
  }
}

/** Generic icon words a script may use, mapped to Lucide (ISC) icon files. */
export const ICON_ALIASES: Record<string, string> = {
  database: "database", db: "database", cpu: "cpu", gpu: "microchip", chip: "microchip", lock: "lock", security: "shield",
  shield: "shield", document: "file-text", paper: "file-text", file: "file-text", user: "user", users: "users", person: "user",
  cloud: "cloud", chart: "chart-line", graph: "chart-line", code: "code", terminal: "terminal", clock: "clock", time: "clock",
  cache: "layers", layers: "layers", money: "dollar-sign", cost: "dollar-sign", speed: "gauge", fast: "zap", agent: "bot",
  bot: "bot", model: "brain", brain: "brain", search: "search", query: "search", table: "table", pipeline: "workflow",
  workflow: "workflow", server: "server", network: "network", key: "key-round", check: "circle-check", warning: "triangle-alert",
  risk: "triangle-alert", globe: "globe", web: "globe", sparkles: "sparkles", ai: "sparkles", eval: "flask-conical", test: "flask-conical",
};

/** Inner SVG markup of a Lucide icon (24x24, stroke based), or undefined. */
export function lucideIcon(word: string, root = "."): string | undefined {
  const name = ICON_ALIASES[norm(word)] ?? norm(word);
  const file = join(root, "node_modules/lucide-static/icons", `${name}.svg`);
  if (!existsSync(file)) return undefined;
  const svg = readFileSync(file, "utf8");
  return svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<!--[\s\S]*?-->/g, "").trim();
}
