import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Llm, LlmRequest } from "../src/editorial/llm.js";
import { checkCaptions, checkTranslation } from "../src/qc/captions.js";
import { checkFlashes, FlashDetector } from "../src/qc/flash.js";
import { contactSheets } from "../src/qc/sheet.js";
import { budget, translateToTurkish } from "../src/subs/translate.js";
import { loudnessProblems, measureLoudness, normalizeLoudness, parseLoudnormJson } from "../src/voice/audio.js";
import { parseSrt, toSrt } from "../src/voice/srt.js";

const W = 16, H = 9;
const frame = (rgb: [number, number, number], area = 1) => {
  const f = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const on = (i % W) < W * area;
    f.set(on ? rgb : [0, 0, 0], i * 3);
  }
  return f;
};
const runFrames = (frames: Uint8Array[], fps = 30) => {
  const d = new FlashDetector(W, H, fps);
  for (const f of frames) d.push(f);
  return d.result();
};

describe("flash check", () => {
  it("fails a 10 Hz white strobe", () => {
    const frames = Array.from({ length: 60 }, (_, i) => frame(Math.floor(i / 1.5) % 2 ? [255, 255, 255] : [0, 0, 0]));
    const r = runFrames(frames);
    expect(r.pass).toBe(false);
    expect(r.worst.flashes).toBeGreaterThan(3);
  });

  it("passes cuts, a slow fade and three flashes a second", () => {
    const cut = [...Array(30).fill(frame([0, 0, 0])), ...Array(30).fill(frame([255, 255, 255]))];
    expect(runFrames(cut).pass).toBe(true);
    const fade = Array.from({ length: 90 }, (_, i) => frame([Math.round((i / 89) * 255), Math.round((i / 89) * 255), Math.round((i / 89) * 255)]));
    const f = runFrames(fade);
    expect(f.pass).toBe(true);
    expect(f.worst.flashes).toBe(0);
    // 3 flashes a second: 6 transitions every 30 frames, 5 frames apart.
    const three = Array.from({ length: 90 }, (_, i) => frame(Math.floor(i / 5) % 2 ? [255, 255, 255] : [0, 0, 0]));
    expect(runFrames(three).pass).toBe(true);
  });

  it("ignores flashing over a small part of the frame, catches it in a quadrant", () => {
    const tiny = Array.from({ length: 60 }, (_, i) => frame(i % 4 < 2 ? [255, 255, 255] : [0, 0, 0], 0.05));
    expect(runFrames(tiny).pass).toBe(true);
    const half = Array.from({ length: 60 }, (_, i) => frame(i % 4 < 2 ? [255, 255, 255] : [0, 0, 0], 0.5));
    const r = runFrames(half);
    expect(r.pass).toBe(false);
  });

  it("counts saturated-red flashing", () => {
    const red = Array.from({ length: 60 }, (_, i) => frame(i % 4 < 2 ? [220, 10, 10] : [40, 40, 40]));
    const r = runFrames(red);
    expect(r.worst.redFlashes).toBeGreaterThan(3);
    expect(r.pass).toBe(false);
  });

  it("reads a real video with ffmpeg and makes a contact sheet", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qc-"));
    const strobe = join(dir, "strobe.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=160x90:r=30:d=2", "-vf", "geq=lum='if(mod(floor(N/2),2),235,16)':cb=128:cr=128", "-pix_fmt", "yuv420p", strobe]);
    const r = await checkFlashes(strobe, 30);
    expect(r.frames).toBe(60);
    expect(r.pass).toBe(false);
    const calm = join(dir, "calm.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=160x90:r=30:d=12", "-pix_fmt", "yuv420p", calm]);
    expect((await checkFlashes(calm, 30)).pass).toBe(true);
    await contactSheets(calm, join(dir, "sheet-%02d.jpg"));
    expect(existsSync(join(dir, "sheet-01.jpg"))).toBe(true);
  });
});

describe("captions", () => {
  const cues = [
    { start: 0, end: 2, text: "Hello there." },
    { start: 2, end: 2.3, text: "Hi" },
    { start: 2.3, end: 3.3, text: "This line is far too long to be read comfortably in one second" },
    { start: 3.2, end: 11, text: "a\nb\nc" },
  ];

  it("round-trips SRT", () => {
    expect(parseSrt(toSrt(cues))).toEqual(cues);
  });

  it("flags reading speed, length, duration, overlap and line count", () => {
    const kinds = checkCaptions(cues).map((i) => `${i.cue}:${i.kind}`);
    expect(kinds).toEqual(expect.arrayContaining(["2:too-short", "3:reading-speed", "3:line-length", "3:overlap", "4:lines", "4:too-long"]));
    expect(kinds.filter((k) => k.startsWith("1:"))).toEqual([]);
  });

  it("checks a translation against its master", () => {
    const master = [{ start: 0, end: 2, text: "The model is open weights and free." }, { start: 2, end: 4, text: "OK." }];
    expect(checkTranslation(master, [{ ...master[0]! }, { start: 2, end: 4, text: "Tamam." }]).map((i) => i.kind)).toEqual(["empty"]);
    expect(checkTranslation(master, [master[0]!])[0]!.message).toMatch(/1 cues/);
    expect(checkTranslation(master, [{ start: 0, end: 2.5, text: "Model açık." }, { start: 2, end: 4, text: "Tamam." }])[0]!.message).toMatch(/times/);
  });
});

describe("Turkish subtitles", () => {
  it("keeps times, wraps lines and asks again only for cues over budget", async () => {
    const master = [
      { start: 0, end: 3, text: "OpenAI released a new model\nthis week." },
      { start: 3, end: 4, text: "It is fast." },
    ];
    const prompts: string[] = [];
    const llm: Llm = {
      async json<T>(req: LlmRequest<T>): Promise<T> {
        prompts.push(req.prompt);
        const out = prompts.length === 1
          ? { cues: [{ i: 0, tr: "OpenAI bu hafta yeni bir model yayınladı." }, { i: 1, tr: "Bu model gerçekten de son derece ama son derece hızlı çalışıyor." }] }
          : { cues: [{ i: 1, tr: "Çok hızlı." }] };
        return req.schema.parse(out);
      },
    };
    expect(budget(master[1]!)).toBe(20);
    const r = await translateToTurkish(llm, master);
    expect(r.calls).toBe(2);
    expect(prompts[1]).toContain('"i":1');
    expect(prompts[1]).not.toContain('"i":0');
    expect(r.cues.map((c) => [c.start, c.end])).toEqual([[0, 3], [3, 4]]);
    expect(r.cues[1]!.text).toBe("Çok hızlı.");
    expect(r.cues[0]!.text.split("\n")).toHaveLength(1);
    expect(r.issues).toEqual([]);
  });
});

describe("loudness", () => {
  it("parses loudnorm output", () => {
    const l = parseLoudnormJson('junk\n{\n\t"input_i" : "-23.50",\n\t"input_tp" : "-4.10",\n\t"input_lra" : "3.20",\n\t"input_thresh" : "-33.9"\n}\n');
    expect(l).toEqual({ integrated: -23.5, truePeak: -4.1, range: 3.2, threshold: -33.9 });
    expect(loudnessProblems(l)).toHaveLength(1);
    expect(loudnessProblems({ ...l, integrated: -14.3, truePeak: -1.2 })).toEqual([]);
  });

  it("brings a quiet voice-like track to -14 LUFS without changing its length", async () => {
    const dir = mkdtempSync(join(tmpdir(), "loud-"));
    const quiet = join(dir, "quiet.mp3");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=f=220:d=6", "-af", "volume=0.05,apulsator=hz=2", "-ac", "1", "-c:a", "libmp3lame", quiet]);
    const out = join(dir, "out.mp3");
    const { before, after } = await normalizeLoudness(quiet, out);
    expect(before.integrated).toBeLessThan(-25);
    expect(Math.abs(after.integrated + 14)).toBeLessThan(1);
    expect(after.truePeak).toBeLessThanOrEqual(-0.5);
    expect((await measureLoudness(out)).integrated).toBeCloseTo(after.integrated, 1);
  }, 30_000);
});
