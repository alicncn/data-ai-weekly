import { describe, expect, it } from "vitest";
import { loadLexicon, makeLexicon, restoreWordTimes, toSpoken, unlistedNames } from "../src/voice/pronounce.js";
import type { TimedWord } from "../src/voice/types.js";

const lex = makeLexicon({ arXiv: "archive", vLLM: "V L L M", "Hugging Face": "hugging face", ONNX: "onyx" });

/** Fake engine timing: one word every 0.5 s, split however the test says. */
const times = (tokens: string[]): TimedWord[] => tokens.map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4 }));

describe("pronunciation sheet", () => {
  it("swaps names for the voice and keeps punctuation and possessives", () => {
    const p = toSpoken('New on arXiv: vLLM\'s scheduler, ("ONNX-Runtime") and Hugging Face.', lex);
    expect(p.spoken).toBe('New on archive: V L L M\'s scheduler, ("onyx-Runtime") and hugging face.');
    expect(p.changed).toEqual(["arXiv", "vLLM", "ONNX", "Hugging Face"]);
    expect(p.words).toHaveLength(9);
  });

  it("leaves text alone when nothing matches, and matches whole words only", () => {
    const p = toSpoken("The arXiving of vLLMs is done.", lex);
    expect(p.spoken).toBe("The arXiving of vLLMs is done.");
    expect(p.changed).toEqual([]);
    const timed = times(p.words);
    expect(restoreWordTimes(p, timed)).toBe(timed);
  });

  it("maps engine times back onto the real spelling (same letters, any split)", () => {
    const p = toSpoken("Read vLLM on arXiv today.", lex);
    // Engine words for "Read V L L M on archive today."
    const timed = times(["Read", "V", "L", "L", "M", "on", "archive", "today."]);
    const back = restoreWordTimes(p, timed);
    expect(back.map((w) => w.text)).toEqual(["Read", "vLLM", "on", "arXiv", "today."]);
    expect(back[1]).toEqual({ text: "vLLM", start: 0.5, end: 2.4 });
    expect(back[3]).toEqual({ text: "arXiv", start: 3, end: 3.4 });
    expect(back[4]!.start).toBe(3.5);
  });

  it("falls back to relative position when the engine spells words differently", () => {
    const p = toSpoken("arXiv had 3 papers.", lex);
    const timed = times(["archive", "had", "three", "papers."]);
    const back = restoreWordTimes(p, timed);
    expect(back.map((w) => w.text)).toEqual(["arXiv", "had", "3", "papers."]);
    for (let i = 1; i < back.length; i++) expect(back[i]!.start).toBeGreaterThanOrEqual(back[i - 1]!.start);
    expect(back[0]!.start).toBe(0);
    expect(back.at(-1)!.end).toBeLessThanOrEqual(1.9);
  });

  it("lists names to listen to", () => {
    expect(unlistedNames("Qwen3 and DuckDB beat GPT-5 on SWE-bench; the AI team at AWS used vLLM and RAG in 2025, 10x faster.", lex))
      .toEqual(["Qwen3", "DuckDB", "GPT-5", "RAG"]);
  });

  it("loads the repo sheet", () => {
    const l = loadLexicon();
    expect(l.find((e) => e.name === "arXiv")?.say).toBe("archive");
  });
});
