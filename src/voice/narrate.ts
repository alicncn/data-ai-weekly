import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Script } from "../script/schema.js";
import { ClipCache, clipKey } from "./cache.js";
import { concatAudio, makeSilence, normalizeLoudness, probeDuration, type Loudness } from "./audio.js";
import { type Lexicon, restoreWordTimes, toSpoken, unlistedNames } from "./pronounce.js";
import { estimateWordTimes, toSrt, wordsToCues } from "./srt.js";
import type { TimedWord, TtsEngine } from "./types.js";

export interface NarrationTiming {
  week: string;
  engine: string;
  file: string;
  duration: number;
  gapSeconds: number;
  /** Loudness of narration.mp3 after normalizing (LUFS / dBTP). */
  loudness?: { integrated: number; truePeak: number; before: number };
  segments: { index: number; heading: string; type: string; storyIds?: string[]; start: number; end: number; timestamps: "engine" | "estimated"; clip?: string; reused?: boolean }[];
  /** Characters sent to the TTS engine in this run (0 when every segment was reused). */
  voicedChars?: number;
}

export interface NarrateOptions {
  script: Script;
  tts: TtsEngine;
  /** Output folder, e.g. data/weeks/2026-W50/audio */
  outDir: string;
  gapSeconds?: number;
  /** Pronunciation sheet (config/pronunciations.yaml): names the voice says differently from how they are spelled. */
  lexicon?: Lexicon;
  log?: (msg: string) => void;
  /**
   * Keep each segment's clip in this cache and reuse clips whose text and
   * voice settings are unchanged. Without it every segment is voiced.
   */
  cache?: ClipCache;
  /** Voice settings part of the cache key (see voiceKey). Required with cache. */
  voice?: string;
  /** Segments (0-based) to voice again even when cached. */
  revoice?: number[];
  /** For tests: replaces ffmpeg/ffprobe. */
  audio?: {
    probeDuration: typeof probeDuration;
    makeSilence: typeof makeSilence;
    concatAudio: typeof concatAudio;
    /** Optional in tests; when missing the joined file is used as it is. */
    normalizeLoudness?: typeof normalizeLoudness;
  };
}

/**
 * Voice every script segment, join them with short pauses, and write
 * narration.mp3, narration.srt and timing.json (segment start/end in the
 * final audio, used for the video and the YouTube chapters).
 */
export async function narrate(opts: NarrateOptions): Promise<NarrationTiming> {
  const log = opts.log ?? (() => {});
  const audio = opts.audio ?? { probeDuration, makeSilence, concatAudio, normalizeLoudness };
  const gap = opts.gapSeconds ?? 0.6;
  const dir = resolve(opts.outDir);
  await mkdir(dir, { recursive: true });

  const clips: string[] = [];
  const allWords: TimedWord[] = [];
  const segmentWords: (TimedWord & { segment: number })[] = [];
  const segments: NarrationTiming["segments"] = [];
  const silence = `${dir}/silence.mp3`;
  await audio.makeSilence(silence, gap);

  let t = 0;
  let voicedChars = 0;
  const keys: string[] = [];
  for (const [i, seg] of opts.script.segments.entries()) {
    const n = String(i + 1).padStart(2, "0");
    log(`Voicing ${n}/${opts.script.segments.length}: ${seg.heading}`);
    const plan = toSpoken(seg.narration, opts.lexicon ?? []);
    if (plan.changed.length) log(`  said as written in the pronunciation sheet: ${[...new Set(plan.changed)].join(", ")}`);
    const key = clipKey({ spoken: plan.spoken, written: seg.narration, voice: opts.voice ?? opts.tts.name });
    const cached = opts.cache && !opts.revoice?.includes(i) ? await opts.cache.get(key) : undefined;
    let file: string, duration: number, words: TimedWord[], stamps: "engine" | "estimated";
    if (cached) {
      file = cached.path;
      duration = await audio.probeDuration(file);
      words = cached.words;
      stamps = cached.timestamps;
      log(`  reused (${cached.origin === "sliced" ? "cut from an earlier narration" : "voiced earlier"}), ${duration.toFixed(1)} s`);
    } else {
      const clip = await opts.tts.synthesize(plan.spoken);
      voicedChars += plan.spoken.length;
      file = `${dir}/seg-${n}.mp3`;
      await writeFile(file, clip.audio);
      duration = await audio.probeDuration(file);
      // Times come back for the spoken text; put them back on the real spelling.
      words = clip.words.length ? restoreWordTimes(plan, clip.words) : estimateWordTimes(seg.narration, duration);
      stamps = clip.words.length ? "engine" : "estimated";
      if (opts.cache) file = (await opts.cache.put({ key, duration: round(duration), words, timestamps: stamps, origin: "voiced", heading: seg.heading }, file)).path;
    }
    keys.push(key);
    const placed = words.map((w) => ({ text: w.text, start: round(Math.min(w.start, duration) + t), end: round(Math.min(w.end, duration) + t) }));
    allWords.push(...placed);
    segmentWords.push(...placed.map((w) => ({ ...w, segment: i })));
    segments.push({
      index: i + 1,
      heading: seg.heading,
      type: seg.type,
      ...(seg.storyIds.length ? { storyIds: seg.storyIds } : {}),
      start: round(t),
      end: round(t + duration),
      timestamps: stamps,
      ...(opts.cache ? { clip: key, reused: !!cached } : {}),
    });
    clips.push(file);
    t += duration;
    if (i < opts.script.segments.length - 1) {
      clips.push(silence);
      t += gap;
    }
  }

  await opts.cache?.save(keys);
  const out = `${dir}/narration.mp3`;
  let level: { before: Loudness; after: Loudness } | undefined;
  if (audio.normalizeLoudness) {
    // Join first, then bring the whole voice track to YouTube's -14 LUFS.
    const joined = `${dir}/narration-joined.mp3`;
    await audio.concatAudio(clips, joined, `${dir}/concat.txt`);
    level = await audio.normalizeLoudness(joined, out);
    await rm(joined, { force: true });
    log(`Loudness: ${level.before.integrated} → ${level.after.integrated} LUFS, peak ${level.after.truePeak} dBTP`);
  } else {
    await audio.concatAudio(clips, out, `${dir}/concat.txt`);
  }
  const duration = await audio.probeDuration(out);
  await writeFile(`${dir}/narration.srt`, toSrt(wordsToCues(allWords)));
  // Word times in the final audio, used to start each visual beat on its cue.
  await writeFile(`${dir}/words.json`, JSON.stringify(segmentWords));
  // Names to listen to: not on the pronunciation sheet, with where they are first said.
  const unsure = new Map<string, number>();
  for (const [i, seg] of opts.script.segments.entries()) {
    for (const name of unlistedNames(seg.narration, opts.lexicon ?? [])) {
      if (unsure.has(name)) continue;
      const w = segmentWords.find((x) => x.segment === i && x.text.includes(name));
      unsure.set(name, w?.start ?? segments[i]!.start);
    }
  }
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  await writeFile(
    `${dir}/names.txt`,
    `# Names not on config/pronunciations.yaml: listen at these times; add any that sound wrong.\n` +
      [...unsure].map(([n, t]) => `${clock(t)}  ${n}`).join("\n") + "\n",
  );
  const timing: NarrationTiming = {
    week: opts.script.week,
    engine: opts.tts.name,
    file: "narration.mp3",
    duration: round(duration),
    gapSeconds: gap,
    ...(level ? { loudness: { integrated: level.after.integrated, truePeak: level.after.truePeak, before: level.before.integrated } } : {}),
    segments,
    voicedChars,
  };
  await writeFile(`${dir}/timing.json`, JSON.stringify(timing, null, 2));
  return timing;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
