import { execFile } from "node:child_process";
import { rename, rm, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Duration of an audio file in seconds (ffprobe). */
export async function probeDuration(path: string): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path]);
  const d = Number(stdout.trim());
  if (!Number.isFinite(d)) throw new Error(`ffprobe could not read ${path}`);
  return d;
}

export async function makeSilence(path: string, seconds: number): Promise<void> {
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", String(seconds), "-c:a", "libmp3lame", "-b:a", "192k", path]);
}

/** Join clips into one mp3 (re-encoded so timing is exact). */
export async function concatAudio(paths: string[], out: string, listPath: string): Promise<void> {
  await writeFile(listPath, paths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  await run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listPath, "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out]);
}

/** YouTube's playback target: -14 LUFS integrated, -1 dBTP true peak. */
export const LOUDNESS_TARGET = { integrated: -14, truePeak: -1, range: 11 } as const;

export interface Loudness {
  /** Integrated loudness, LUFS. */
  integrated: number;
  /** True peak, dBTP. */
  truePeak: number;
  /** Loudness range, LU. */
  range: number;
  threshold: number;
}

const ffmpegStderr = async (args: string[]): Promise<string> => {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", ...args], { maxBuffer: 1 << 26 });
  return stderr;
};

/** Read the JSON block ffmpeg's loudnorm filter prints. */
export function parseLoudnormJson(stderr: string): Loudness {
  const m = stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!m) throw new Error("ffmpeg loudnorm printed no measurement");
  const j = JSON.parse(m[0]) as Record<string, string>;
  const num = (k: string) => {
    const v = Number(j[k]);
    return Number.isFinite(v) ? v : -99;
  };
  return { integrated: num("input_i"), truePeak: num("input_tp"), range: num("input_lra"), threshold: num("input_thresh") };
}

/** Measure the loudness of the audio in a file (audio or video). */
export async function measureLoudness(path: string): Promise<Loudness> {
  const t = LOUDNESS_TARGET;
  return parseLoudnormJson(await ffmpegStderr(["-i", path, "-vn", "-af", `loudnorm=I=${t.integrated}:TP=${t.truePeak}:LRA=${t.range}:print_format=json`, "-f", "null", "-"]));
}

/**
 * Bring a voice track to the YouTube target in two passes: measure, then
 * apply loudnorm with the measured values (linear when possible, so the voice
 * keeps its dynamics), with peaks held under the limit. A gentle high-pass
 * removes rumble first. Timing does not change.
 * Adapted from Odysseus mix.mjs (MIT, see CREDITS.md).
 */
export async function normalizeLoudness(input: string, out: string): Promise<{ before: Loudness; after: Loudness }> {
  const t = LOUDNESS_TARGET;
  const pre = "highpass=f=70";
  const before = parseLoudnormJson(
    await ffmpegStderr(["-i", input, "-vn", "-af", `${pre},loudnorm=I=${t.integrated}:TP=${t.truePeak}:LRA=${t.range}:print_format=json`, "-f", "null", "-"]),
  );
  const measured = `measured_I=${before.integrated}:measured_TP=${before.truePeak}:measured_LRA=${before.range}:measured_thresh=${before.threshold}`;
  await run("ffmpeg", [
    "-y", "-v", "error", "-i", input,
    "-af", `${pre},loudnorm=I=${t.integrated}:TP=${t.truePeak}:LRA=${t.range}:${measured}:linear=true`,
    "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out,
  ]);
  let after = await measureLoudness(out);
  // Linear mode cannot reach the target when that would push peaks over the
  // limit (quiet voice with sharp peaks): then add the missing gain to the
  // normalized file and let a fast limiter catch the few peaks.
  // A limiter that catches many peaks lowers the loudness a little, so repeat a few times.
  for (let k = 0; k < 3 && Math.abs(after.integrated - t.integrated) > 0.5; k++) {
    const prev = `${out}.prev.mp3`;
    await rename(out, prev);
    await run("ffmpeg", [
      "-y", "-v", "error", "-i", prev,
      // Plain gain to the target, with a limiter holding peaks half a dB under the ceiling.
      "-af", `volume=${(t.integrated - after.integrated).toFixed(2)}dB,alimiter=limit=${Math.pow(10, (t.truePeak - 0.5) / 20).toFixed(4)}:level=false:attack=2:release=40`,
      "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", out,
    ]);
    await rm(prev, { force: true });
    after = await measureLoudness(out);
  }
  return { before, after };
}

/** Problems with a track's loudness against the YouTube target (empty when fine). */
export function loudnessProblems(l: Loudness, tolerance = 1): string[] {
  const t = LOUDNESS_TARGET;
  const out: string[] = [];
  if (Math.abs(l.integrated - t.integrated) > tolerance) out.push(`loudness is ${l.integrated} LUFS; the target is ${t.integrated} ± ${tolerance}`);
  if (l.truePeak > t.truePeak + 0.5) out.push(`true peak is ${l.truePeak} dBTP; keep it at or under ${t.truePeak}`);
  return out;
}
