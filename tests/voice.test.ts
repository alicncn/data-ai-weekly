import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Script } from "../src/script/schema.js";
import { FishAudio, parseTimestampStream, resolveVoiceId } from "../src/voice/fishAudio.js";
import { ClipCache } from "../src/voice/cache.js";
import { narrate } from "../src/voice/narrate.js";
import { estimateWordTimes, toSrt, wordsToCues, wrap } from "../src/voice/srt.js";
import type { TtsEngine } from "../src/voice/types.js";

const sse = (events: object[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

describe("Fish Audio", () => {
  it("parses the timestamp stream: audio in order, latest alignment per chunk, global times", () => {
    const body = sse([
      { audio_base64: Buffer.from("AA").toString("base64"), chunk_seq: 0, chunk_audio_offset_sec: 0, alignment: { segments: [{ text: "Hello", start: 0, end: 0.4 }] } },
      { audio_base64: Buffer.from("BB").toString("base64"), chunk_seq: 0, alignment: { segments: [{ text: "Hello", start: 0, end: 0.4 }, { text: "world.", start: 0.5, end: 0.9 }], audio_duration: 1 } },
      { audio_base64: Buffer.from("CC").toString("base64"), chunk_seq: 1, chunk_audio_offset_sec: 1, alignment: { segments: [{ text: "Next", start: 0.1, end: 0.3 }] } },
      { audio_base64: Buffer.from("DD").toString("base64"), chunk_seq: 1, alignment: null },
    ]);
    const clip = parseTimestampStream(body);
    expect(clip.audio.toString()).toBe("AABBCCDD");
    expect(clip.words).toEqual([
      { text: "Hello", start: 0, end: 0.4 },
      { text: "world.", start: 0.5, end: 0.9 },
      { text: "Next", start: 1.1, end: 1.3 },
    ]);
  });

  it("finds the voice by exact title and refuses untrained or missing ones", async () => {
    const fake = (items: object[]) => (async () => new Response(JSON.stringify({ total: items.length, items }))) as unknown as typeof fetch;
    expect(await resolveVoiceId("k", "data-ai-weekly", fake([{ _id: "x1", title: "data-ai-weekly-old", state: "trained" }, { _id: "v1", title: "Data-AI-Weekly", state: "trained" }]))).toBe("v1");
    await expect(resolveVoiceId("k", "data-ai-weekly", fake([{ _id: "v1", title: "data-ai-weekly", state: "training" }]))).rejects.toThrow(/not ready/);
    await expect(resolveVoiceId("k", "data-ai-weekly", fake([{ _id: "z", title: "other", state: "trained" }]))).rejects.toThrow(/found: "other"/);
  });

  it("sends the voice, model header and English settings; retries only on 503", async () => {
    const calls: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
    let n = 0;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      calls.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      if (n++ === 0) return new Response("busy", { status: 503 });
      return new Response(sse([{ audio_base64: Buffer.from("A").toString("base64"), chunk_seq: 0, alignment: null }]));
    }) as unknown as typeof fetch;
    const tts = new FishAudio({ apiKey: "k", voiceId: "v1", model: "s3-pro", fetchImpl });
    const clip = await tts.synthesize("Hi.");
    expect(clip.audio.length).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.headers.model).toBe("s3-pro");
    expect(calls[0]!.body).toMatchObject({ reference_id: "v1", format: "mp3", language: "en", normalize: true });

    const denied = new FishAudio({ apiKey: "k", voiceId: "v1", fetchImpl: (async () => new Response("no credit", { status: 402 })) as unknown as typeof fetch });
    await expect(denied.synthesize("x")).rejects.toThrow(/HTTP 402/);
  }, 15_000);
});

describe("subtitles", () => {
  const words = "Welcome to Data and AI Weekly. This week DuckDB shows up inside Amazon Athena and Aurora starts syncing straight into Iceberg tables."
    .split(" ")
    .map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.35 }));

  it("breaks cues at sentences, keeps them short, and wraps to two lines", () => {
    const cues = wordsToCues(words);
    expect(cues[0]!.text).toBe("Welcome to Data and AI Weekly.");
    for (const c of cues) {
      expect(c.end - c.start).toBeLessThanOrEqual(6);
      for (const line of c.text.split("\n")) expect(line.length).toBeLessThanOrEqual(42);
      expect(c.text.split("\n").length).toBeLessThanOrEqual(2);
    }
    expect(cues.map((c) => c.text.replace("\n", " ")).join(" ")).toBe(words.map((w) => w.text).join(" "));
  });

  it("formats SRT", () => {
    const srt = toSrt([{ start: 0, end: 1.5, text: "Hi" }, { start: 61.25, end: 3725.5, text: "Bye" }]);
    expect(srt).toBe("1\n00:00:00,000 --> 00:00:01,500\nHi\n\n2\n00:01:01,250 --> 01:02:05,500\nBye\n");
    expect(wrap("short")).toBe("short");
  });

  it("keeps every subtitle line within 42 characters", () => {
    const text = "Alibaba's Qwen 4 family now runs comfortably on a single consumer laptop GPU, and the smallest variants even fit on phones with quantization applied to every layer of the model weights today".split(" ");
    for (let shift = 0; shift < 8; shift++) {
      const words = text.slice(shift).map((t, k) => ({ text: t, start: k * 0.3, end: k * 0.3 + 0.25 }));
      for (const c of wordsToCues(words)) for (const line of c.text.split("\n")) expect(line.length).toBeLessThanOrEqual(42);
    }
  });

  it("estimates word times across the clip", () => {
    const w = estimateWordTimes("a bb ccc", 9);
    expect(w[0]!.start).toBe(0);
    expect(w.at(-1)!.end).toBeCloseTo(9);
  });
});

describe("narrate (real ffmpeg)", () => {
  const tone = (seconds: number) => {
    const dir = mkdtempSync(join(tmpdir(), "tone-"));
    const f = join(dir, "t.mp3");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, "-ac", "1", "-c:a", "libmp3lame", f]);
    return readFileSync(f);
  };

  it("voices each segment, joins with pauses, writes SRT and timing", async () => {
    const script = Script.parse({
      version: 2, title: "T", week: "2026-W50", generatedAt: "x", model: "m", wordsPerMinute: 150, totalWords: 9, estimatedSeconds: 4, references: [], tone: { avgSentenceWords: 3, issues: [] }, warnings: [],
      segments: [
        { type: "intro", storyIds: [], heading: "Intro", narration: "Hello there. Welcome.", beats: [], terms: [], references: [], words: 3, estimatedSeconds: 1 },
        { type: "outro", storyIds: [], heading: "Outro", narration: "That is the week.", beats: [], terms: [], references: [], words: 4, estimatedSeconds: 2 },
      ],
    });
    let i = 0;
    const tts: TtsEngine = {
      name: "fake",
      async synthesize() {
        return i++ === 0
          ? { audio: tone(1.5), words: [{ text: "Hello", start: 0, end: 0.4 }, { text: "there.", start: 0.4, end: 0.8 }, { text: "Welcome.", start: 0.9, end: 1.4 }] }
          : { audio: tone(2), words: [] };
      },
    };
    const out = mkdtempSync(join(tmpdir(), "narr-"));
    const timing = await narrate({ script, tts, outDir: out, gapSeconds: 0.5 });
    expect(timing.segments.map((s) => s.timestamps)).toEqual(["engine", "estimated"]);
    expect(timing.segments[1]!.start).toBeCloseTo(timing.segments[0]!.end + 0.5, 1);
    expect(timing.duration).toBeGreaterThan(3.8);
    expect(timing.duration).toBeLessThan(4.3);
    const srt = readFileSync(join(out, "narration.srt"), "utf8");
    expect(srt).toContain("Hello there.");
    expect(srt).toContain("That is the week.");
    expect(JSON.parse(readFileSync(join(out, "timing.json"), "utf8")).file).toBe("narration.mp3");
  }, 30_000);
  it("reuses cached segment clips and voices only what changed", async () => {
    const mk = (outro: string) => Script.parse({
      version: 2, title: "T", week: "2026-W50", generatedAt: "x", model: "m", wordsPerMinute: 150, totalWords: 9, estimatedSeconds: 4, references: [], tone: { avgSentenceWords: 3, issues: [] }, warnings: [],
      segments: [
        { type: "intro", storyIds: [], heading: "Intro", narration: "Hello there.", beats: [], terms: [], references: [], words: 2, estimatedSeconds: 1 },
        { type: "outro", storyIds: [], heading: "Outro", narration: outro, beats: [], terms: [], references: [], words: 4, estimatedSeconds: 2 },
      ],
    });
    const said: string[] = [];
    const tts: TtsEngine = { name: "fake", async synthesize(text) { said.push(text); return { audio: tone(1), words: [] }; } };
    const first = mkdtempSync(join(tmpdir(), "narr-a-"));
    await narrate({ script: mk("That is the week."), tts, outDir: first, cache: new ClipCache(join(first, "clips")), voice: "v1" });
    expect(said).toHaveLength(2);
    // A new run that can read the first run's clips: only the changed outro is voiced.
    const second = mkdtempSync(join(tmpdir(), "narr-b-"));
    const t2 = await narrate({ script: mk("That was the week."), tts, outDir: second, cache: new ClipCache(join(second, "clips"), [join(first, "clips")]), voice: "v1" });
    expect(said).toEqual(["Hello there.", "That is the week.", "That was the week."]);
    expect(t2.segments.map((s) => s.reused)).toEqual([true, false]);
    expect(t2.voicedChars).toBe("That was the week.".length);
    // Other voice settings never reuse a clip.
    const third = mkdtempSync(join(tmpdir(), "narr-c-"));
    await narrate({ script: mk("That was the week."), tts, outDir: third, cache: new ClipCache(join(third, "clips"), [join(second, "clips")]), voice: "v2" });
    expect(said).toHaveLength(5);
  }, 30_000);
});
