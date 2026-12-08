import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TimedWord } from "./types.js";

const run = promisify(execFile);

/**
 * Per-segment voice clips kept between runs. A clip is found again by a key
 * made from exactly what decides how it sounds: the spoken text, the written
 * text (for subtitle word times), and the voice, model and speed. A segment
 * whose key is unchanged is copied instead of being voiced again, so editing
 * one story costs one story's worth of TTS.
 */

export interface CachedClip {
  key: string;
  /** File name inside the cache folder. */
  file: string;
  duration: number;
  /** Word times relative to the start of the clip, real spelling. */
  words: TimedWord[];
  timestamps: "engine" | "estimated";
  /** How the clip was made: "voiced" by the engine, or "sliced" from an older narration.mp3. */
  origin: "voiced" | "sliced";
  heading?: string;
}

export interface ClipManifest {
  version: 1;
  clips: CachedClip[];
}

export const MANIFEST = "manifest.json";

export function clipKey(parts: { spoken: string; written: string; voice: string }): string {
  return createHash("sha256").update(`${parts.voice}\n--\n${parts.spoken}\n--\n${parts.written}`).digest("hex").slice(0, 24);
}

/** The voice settings part of the key. */
export const voiceKey = (o: { engine: string; voice: string; model?: string; speed?: number }) =>
  `${o.engine}|${o.voice}|${o.model ?? ""}|${o.speed ?? 1}`;

export function readManifest(dir: string): ClipManifest {
  const file = join(dir, MANIFEST);
  if (!existsSync(file)) return { version: 1, clips: [] };
  const m = JSON.parse(readFileSync(file, "utf8")) as ClipManifest;
  return { version: 1, clips: Array.isArray(m.clips) ? m.clips : [] };
}

/** Clip store: one folder of mp3s plus manifest.json, with read-only folders from earlier runs to copy from. */
export class ClipCache {
  private readonly own: Map<string, CachedClip>;
  private readonly earlier: { dir: string; clips: Map<string, CachedClip> }[];

  constructor(readonly dir: string, reuseDirs: string[] = []) {
    this.dir = resolve(dir);
    this.own = new Map(readManifest(this.dir).clips.map((c) => [c.key, c]));
    this.earlier = reuseDirs
      .filter((d) => existsSync(join(d, MANIFEST)))
      .map((d) => ({ dir: resolve(d), clips: new Map(readManifest(d).clips.map((c) => [c.key, c])) }));
  }

  /** Path and record of a cached clip, copied into this cache if it came from an earlier run. */
  async get(key: string): Promise<(CachedClip & { path: string }) | undefined> {
    const mine = this.own.get(key);
    if (mine && existsSync(join(this.dir, mine.file))) return { ...mine, path: join(this.dir, mine.file) };
    for (const e of this.earlier) {
      const c = e.clips.get(key);
      if (!c || !existsSync(join(e.dir, c.file))) continue;
      await mkdir(this.dir, { recursive: true });
      await copyFile(join(e.dir, c.file), join(this.dir, c.file));
      this.own.set(key, c);
      return { ...c, path: join(this.dir, c.file) };
    }
    return undefined;
  }

  async put(clip: Omit<CachedClip, "file">, audio: Buffer | string): Promise<CachedClip & { path: string }> {
    await mkdir(this.dir, { recursive: true });
    const file = `${clip.key}.mp3`;
    const path = join(this.dir, file);
    if (typeof audio === "string") await copyFile(audio, path);
    else await writeFile(path, audio);
    const rec = { ...clip, file };
    this.own.set(clip.key, rec);
    return { ...rec, path };
  }

  /** Write manifest.json listing only the given keys (the clips this episode uses). */
  async save(keep: string[]): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const clips = keep.map((k) => this.own.get(k)).filter((c): c is CachedClip => !!c);
    await writeFile(join(this.dir, MANIFEST), JSON.stringify({ version: 1, clips } satisfies ClipManifest, null, 2));
  }
}

/** Cut [start, end] seconds out of an mp3 (re-encoded, so the cut is exact). */
export async function cutAudio(input: string, start: number, end: number, out: string): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-ss", String(start), "-to", String(end), "-i", input, "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out]);
}

interface OldTiming {
  segments: { index: number; heading: string; start: number; end: number; timestamps: "engine" | "estimated" }[];
}

/**
 * Seed a clip cache from an older narration that predates the cache: cut each
 * segment out of its narration.mp3 and key it with that run's own script, so
 * unchanged segments are reused. Returns how many clips were added.
 */
export async function seedFromNarration(opts: {
  audioDir: string;
  segments: { spoken: string; written: string; heading: string }[];
  voice: string;
  cache: ClipCache;
  cut?: typeof cutAudio;
}): Promise<number> {
  const timingFile = join(opts.audioDir, "timing.json");
  const audioFile = join(opts.audioDir, "narration.mp3");
  if (!existsSync(timingFile) || !existsSync(audioFile)) return 0;
  const timing = JSON.parse(await readFile(timingFile, "utf8")) as OldTiming;
  const wordsFile = join(opts.audioDir, "words.json");
  const words = existsSync(wordsFile) ? (JSON.parse(await readFile(wordsFile, "utf8")) as (TimedWord & { segment: number })[]) : [];
  if (timing.segments.length !== opts.segments.length) return 0;
  const cut = opts.cut ?? cutAudio;
  let added = 0;
  for (const [i, seg] of timing.segments.entries()) {
    const s = opts.segments[i]!;
    const key = clipKey({ spoken: s.spoken, written: s.written, voice: opts.voice });
    if (await opts.cache.get(key)) continue;
    const tmp = join(opts.cache.dir, `slice-${i}.mp3`);
    await mkdir(opts.cache.dir, { recursive: true });
    await cut(audioFile, seg.start, seg.end, tmp);
    const rel = words
      .filter((w) => w.segment === i)
      .map((w) => ({ text: w.text, start: round(w.start - seg.start), end: round(w.end - seg.start) }));
    await opts.cache.put({ key, duration: round(seg.end - seg.start), words: rel, timestamps: seg.timestamps, origin: "sliced", heading: s.heading }, tmp);
    await rm(tmp, { force: true });
    added++;
  }
  return added;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
