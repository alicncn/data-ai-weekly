import { describe, expect, it } from "vitest";
import { LogoRegistry, lucideIcon, monogram, safeSvg } from "../src/video/logos.js";

const reg = LogoRegistry.load();

describe("logos", () => {
  it("finds Simple Icons by registry alias and by title", () => {
    expect(reg.resolve("duckdb")).toMatchObject({ kind: "path", source: "simple-icons:duckdb" });
    expect(reg.resolve("Gemini API")).toMatchObject({ kind: "path", source: "simple-icons:googlegemini", title: "Google Gemini" });
    expect(reg.resolve("Apache Spark")).toMatchObject({ kind: "path", source: "simple-icons:apachespark" });
  });

  it("falls back to a monogram, keeping the product name", () => {
    const athena = reg.resolve("Athena");
    expect(athena.title).toBe("Amazon Athena");
    if (athena.kind === "monogram") expect(athena.text).toBe("AA");
    expect(reg.resolve("Totally Unknown Labs")).toEqual({ kind: "monogram", text: "TUL", title: "Totally Unknown Labs", source: "fallback" });
    expect(monogram("Ergo")).toBe("ERG");
  });

  it("strips scripts from repo SVGs", () => {
    expect(safeSvg('<?xml version="1.0"?><svg onload="x()"><script>alert(1)</script><path d="M0"/></svg>')).toBe('<svg><path d="M0"/></svg>');
  });

  it("maps icon words to Lucide icons", () => {
    expect(lucideIcon("database")).toContain("<");
    expect(lucideIcon("gpu")).toContain("<");
    expect(lucideIcon("no-such-icon-word")).toBeUndefined();
  });
});
