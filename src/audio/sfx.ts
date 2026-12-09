import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Sound effects made with ffmpeg from noise and tones, so there is nothing to
 * license. Each is short and soft; the mixer sets the level.
 */
export const SFX = {
  /** A clipping landing on the desk: a short, dry burst of filtered noise. */
  paper: "anoisesrc=d=0.22:c=pink:a=0.9,highpass=f=900,lowpass=f=5200,afade=t=in:d=0.006,afade=t=out:st=0.03:d=0.19:curve=exp",
  /** A highlighter stroke: a soft, slightly rough hiss that rises and falls. */
  marker: "anoisesrc=d=0.38:c=white:a=0.5,bandpass=f=3800:width_type=o:w=1.2,tremolo=f=28:d=0.35,afade=t=in:d=0.08,afade=t=out:st=0.2:d=0.18",
  /** A node appearing: a round, quick tone that drops in pitch. */
  pop: "aevalsrc='0.8*sin(2*PI*(220+380*exp(-t*38))*t)*exp(-t*26)':d=0.16,lowpass=f=2400",
  /** A scene change: a wide airy sweep. */
  whoosh: "anoisesrc=d=0.6:c=pink:a=0.8,bandpass=f=1100:width_type=o:w=2.2,afade=t=in:d=0.28:curve=qsin,afade=t=out:st=0.28:d=0.32:curve=qsin",
  /** A number landing: a tiny click. */
  tick: "aevalsrc='0.7*sin(2*PI*2300*t)*exp(-t*180)':d=0.05",
} as const;

export type SfxKind = keyof typeof SFX;

/** Write every effect as a mono 44.1 kHz WAV into dir; returns kind → path. */
export async function makeSfx(dir: string): Promise<Record<SfxKind, string>> {
  await mkdir(dir, { recursive: true });
  const out = {} as Record<SfxKind, string>;
  for (const [kind, graph] of Object.entries(SFX) as [SfxKind, string][]) {
    const file = join(dir, `${kind}.wav`);
    if (!existsSync(file)) {
      await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `${graph},aformat=sample_rates=44100:channel_layouts=mono`, "-c:a", "pcm_s16le", file]);
    }
    out[kind] = file;
  }
  return out;
}
