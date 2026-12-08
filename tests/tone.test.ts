import { describe, expect, it } from "vitest";
import { checkCues, checkTone, sentences } from "../src/script/tone.js";

const seg = (narration: string, extra: Record<string, unknown> = {}) => ({
  type: "story" as const, storyIds: [], heading: "H", narration, beats: [], terms: [], references: [], ...extra,
});
const doc = (...segments: ReturnType<typeof seg>[]) => ({ title: "T", segments });

describe("tone check", () => {
  it("passes short, direct narration", () => {
    const r = checkTone(doc(seg("You run Athena? Good news. AWS says it got faster. I'd test it on your slowest query.")));
    expect(r.issues).toEqual([]);
    expect(r.avgSentenceWords).toBeLessThan(6);
  });

  it("flags lecture patterns from the first episode", () => {
    const w1 = "DuckDB is an open-source analytical database that runs inside your process, known for fast columnar queries.";
    const w2 = "Athena is a serverless query service that lets you submit SQL and pay per query while AWS runs the compute for you.";
    const r = checkTone(doc(seg(`${w1} ${w2} Try this: run it.`), seg("Next, a game-changer. Try this: wait.")));
    expect(r.issues.some((i) => i.includes("dictionary-style definitions"))).toBe(true);
    expect(r.issues).toContain('hype word "game-changer"');
    expect(r.issues).toContain('stock phrase "try this:" used 2 times');
    expect(r.issues.some((i) => i.includes("never talks to the viewer"))).toBe(true);
  });

  it("flags long sentences and repeated openers", () => {
    const long = Array.from({ length: 35 }, () => "word").join(" ") + ".";
    const r = checkTone(doc(seg(`So you see. ${long}`), seg("So you know."), seg("So your turn.")));
    expect(r.issues.some((i) => i.includes("over 30 words"))).toBe(true);
    expect(r.issues).toContain('3 segments open with "so"');
  });

  it("splits sentences without breaking on e.g.", () => {
    expect(sentences("Use a fast engine, e.g. DuckDB. It works!")).toEqual(["Use a fast engine, e.g DuckDB.", "It works!"]);
  });

  it("checks that cues appear in order", () => {
    const d = doc(seg("AWS put DuckDB inside Athena. It's twice as fast.", {
      beats: [{ cue: "DuckDB inside Athena", kind: "graph" }, { cue: "twice as fast", kind: "stat" }, { cue: "AWS put", kind: "headline" }],
    }) as never);
    expect(checkCues(d)).toEqual(['"H": cue "AWS put" is not in the narration (in order)']);
  });
});
