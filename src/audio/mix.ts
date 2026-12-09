import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { z } from "zod";
import { measureLoudness, normalizeLoudness, type Loudness } from "../voice/audio.js";
import type { SfxEvent } from "./events.js";
import type { SfxKind } from "./sfx.js";

const run = promisify(execFile);

/** config/audio.yaml: the music bed and effect levels. */
export const AudioConfig = z.object({
  /** Music file (repo path); empty for no music. A folder picks its first audio file. */
  music: z.string().default(""),
  /** Music loudness (LUFS) while nobody speaks; under the voice it ducks further. The voice sits at about -14. */
  musicLufs: z.number().default(-27),
  /** How far the music ducks under the voice (ratio of the sidechain compressor). */
  duckRatio: z.number().default(6),
  /** Sound effect level in dB. */
  sfxDb: z.number().default(-16),
  sfx: z.boolean().default(true),
});
export type AudioConfig = z.infer<typeof AudioConfig>;

export function loadAudioConfig(file = "config/audio.yaml"): AudioConfig {
  if (!existsSync(file)) return AudioConfig.parse({});
  return AudioConfig.parse(parse(readFileSync(file, "utf8")) ?? {});
}

/** The music file to use: the configured file, or the first audio file in a configured folder. */
export function musicFile(cfg: AudioConfig, list: (dir: string) => string[]): string | undefined {
  if (!cfg.music) return undefined;
  if (/\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(cfg.music)) return existsSync(cfg.music) ? cfg.music : undefined;
  if (!existsSync(cfg.music)) return undefined;
  const f = list(cfg.music).filter((n) => /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(n)).sort()[0];
  return f ? join(cfg.music, f) : undefined;
}

const db = (d: number) => Math.pow(10, d / 20).toFixed(4);

/** ffmpeg filter graph that places every effect at its time on one track. */
export function sfxGraph(events: SfxEvent[], kinds: SfxKind[], totalSeconds: number, sfxDb: number): string {
  const parts: string[] = [];
  const labels: string[] = [];
  kinds.forEach((kind, input) => {
    const mine = events.filter((e) => e.kind === kind);
    if (!mine.length) return;
    parts.push(`[${input}:a]asplit=${mine.length}${mine.map((_, j) => `[${kind}${j}]`).join("")}`);
    mine.forEach((e, j) => {
      const l = `e_${kind}${j}`;
      parts.push(`[${kind}${j}]adelay=${Math.round(e.at * 1000)}:all=1,volume=${db(sfxDb)}*${e.gain.toFixed(2)}[${l}]`);
      labels.push(`[${l}]`);
    });
  });
  if (!labels.length) return `anullsrc=r=44100:cl=mono,atrim=0:${totalSeconds.toFixed(3)}[sfx]`;
  parts.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,apad,atrim=0:${totalSeconds.toFixed(3)}[sfx]`);
  return parts.join(";");
}

/**
 * Mix the episode's sound: the voice (starting after the lead-in), the music
 * bed ducked under the voice with a fade at both ends, and the effects. The
 * mix is brought to -14 LUFS. Video is never touched, so changing the music
 * or the levels needs no new render.
 */
export async function mixEpisode(opts: {
  voice: string;
  leadIn: number;
  totalSeconds: number;
  music?: string;
  sfx?: { files: Record<SfxKind, string>; events: SfxEvent[] };
  cfg: AudioConfig;
  workDir: string;
  out: string;
}): Promise<{ loudness: Loudness; effects: number; music: boolean }> {
  const T = opts.totalSeconds.toFixed(3);
  const sfxWav = join(opts.workDir, "sfx.wav");
  const kinds = opts.sfx ? (Object.keys(opts.sfx.files) as SfxKind[]) : [];
  if (opts.sfx && opts.cfg.sfx) {
    const graph = sfxGraph(opts.sfx.events, kinds, opts.totalSeconds, opts.cfg.sfxDb);
    const script = join(opts.workDir, "sfx.filter");
    await writeFile(script, graph);
    await run("ffmpeg", ["-y", "-v", "error", ...kinds.flatMap((k) => ["-i", opts.sfx!.files[k]]), "-filter_complex_script", script, "-map", "[sfx]", "-ac", "1", "-ar", "44100", sfxWav], { maxBuffer: 1 << 26 });
  } else {
    await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `anullsrc=r=44100:cl=mono`, "-t", T, sfxWav]);
  }

  const inputs = ["-i", opts.voice, "-i", sfxWav];
  const delay = Math.round(opts.leadIn * 1000);
  // Voice at the target first, so the music and effects levels mean the same in every episode.
  const voiceGain = Math.max(-20, Math.min(20, -14 - (await measureLoudness(opts.voice)).integrated));
  const g: string[] = [`[0:a]aresample=44100,aformat=channel_layouts=mono,volume=${db(voiceGain)},adelay=${delay}:all=1,apad,atrim=0:${T},asplit=2[voice][key]`];
  let mixIn = "[voice][1:a]";
  let n = 2;
  if (opts.music) {
    inputs.push("-stream_loop", "-1", "-i", opts.music);
    const fadeOut = Math.max(0, opts.totalSeconds - 3).toFixed(3);
    // Bring any track to the same bed level, whatever its own loudness.
    const own = await measureLoudness(opts.music);
    const gainDb = Math.max(-40, Math.min(20, opts.cfg.musicLufs - own.integrated));
    g.push(
      `[2:a]aresample=44100,aformat=channel_layouts=mono,atrim=0:${T},volume=${db(gainDb)},afade=t=in:d=1.5,afade=t=out:st=${fadeOut}:d=3[bed]`,
      `[bed][key]sidechaincompress=threshold=0.015:ratio=${opts.cfg.duckRatio}:attack=25:release=450:makeup=1[music]`,
    );
    mixIn += "[music]";
    n = 3;
  } else {
    g.push("[key]anullsink");
  }
  g.push(`${mixIn}amix=inputs=${n}:normalize=0:duration=first[mix]`);
  const raw = join(opts.workDir, "mix-raw.wav");
  await run("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", g.join(";"), "-map", "[mix]", "-t", T, "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", raw], { maxBuffer: 1 << 26 });
  const level = await normalizeLoudness(raw, opts.out);
  await rm(raw, { force: true });
  return { loudness: level.after, effects: opts.sfx && opts.cfg.sfx ? opts.sfx.events.length : 0, music: !!opts.music };
}

/** Put a new sound track under a video (the picture is copied, not re-encoded). */
export async function replaceAudio(video: string, audio: string): Promise<void> {
  const tmp = `${video}.tmp.mp4`;
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", tmp]);
  await rename(tmp, video);
}
