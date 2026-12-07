import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Http } from "../src/lib/http.js";
import { HttpError } from "../src/lib/http.js";

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));
export const fixture = (name: string) => readFileSync(dir + name, "utf8");

/** Http double: routes are matched by URL prefix; unknown URLs 404. */
export function fixtureHttp(routes: Record<string, string>, statuses: Record<string, number> = {}): Http & { calls: string[] } {
  const calls: string[] = [];
  const find = (url: string) => {
    calls.push(url);
    const key = Object.keys(routes)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    if (!key) throw new HttpError(url, 404);
    return routes[key]!;
  };
  return {
    calls,
    async text(url) {
      return find(url);
    },
    async json(url) {
      return JSON.parse(find(url));
    },
    async status(url) {
      const key = Object.keys(statuses).find((k) => url.startsWith(k));
      return key ? statuses[key]! : 200;
    },
  };
}
