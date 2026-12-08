import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Script } from "../script/schema.js";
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
  segments: { index: number; heading: string; type: string; storyIds?: string[]; start: number; end: number; timestamps: "engine" | "estimated" }[];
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
  for (const [i, seg] of opts.script.segments.entries()) {
    const n = String(i + 1).padStart(2, "0");
    log(`Voicing ${n}/${opts.script.segments.length}: ${seg.heading}`);
    const plan = toSpoken(seg.narration, opts.lexicon ?? []);
    if (plan.changed.length) log(`  said as written in the pronunciation sheet: ${[...new Set(plan.changed)].join(", ")}`);
    const clip = await opts.tts.synthesize(plan.spoken);
    const file = `${dir}/seg-${n}.mp3`;
    await writeFile(file, clip.audio);
    const duration = await audio.probeDuration(file);
    // Times come back for the spoken text; put them back on the real spelling.
    const words = clip.words.length ? restoreWordTimes(plan, clip.words) : estimateWordTimes(seg.narration, duration);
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
      timestamps: clip.words.length ? "engine" : "estimated",
    });
    clips.push(file);
    t += duration;
    if (i < opts.script.segments.length - 1) {
      clips.push(silence);
      t += gap;
    }
  }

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
  };
  await writeFile(`${dir}/timing.json`, JSON.stringify(timing, null, 2));
  return timing;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
