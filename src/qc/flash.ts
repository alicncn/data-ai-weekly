import { spawn } from "node:child_process";

/**
 * Photosensitive flash check, after the WCAG 2.3.1 general-flash and
 * red-flash rules (the rule of thumb behind the Harding test): a "flash" is a
 * pair of opposing luminance changes of at least 10% where the darker state
 * is under 0.8, over at least a quarter of the watched area. More than three
 * general flashes or more than three saturated-red flashes in any one
 * second fails. Red flashes are also reported, since they are the riskier kind.
 * Idea adapted from Odysseus qc.mjs (MIT, see CREDITS.md).
 */

export const FLASH_RULES = { minDelta: 0.1, maxDark: 0.8, minArea: 0.25, maxFlashesPerSecond: 3 } as const;

export interface FlashResult {
  frames: number;
  fps: number;
  /** Worst one-second window. */
  worst: { flashes: number; redFlashes: number; at: number; region: string };
  /** Times (s) of windows that break a rule. */
  failures: { at: number; flashes: number; redFlashes: number; region: string }[];
  pass: boolean;
}

/** sRGB 0-255 → relative luminance 0-1. */
const LIN = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export const luminance = (r: number, g: number, b: number) => 0.2126 * LIN[r]! + 0.7152 * LIN[g]! + 0.0722 * LIN[b]!;
/** Saturated red, as WCAG defines it: R / (R + G + B) >= 0.8. */
export const isSaturatedRed = (r: number, g: number, b: number) => r + g + b > 0 && r / (r + g + b) >= 0.8 && r > 64;

interface Region { name: string; x0: number; y0: number; x1: number; y1: number }

/** The whole frame plus five half-size windows (four quadrants and the centre). */
export function regions(w: number, h: number): Region[] {
  const hw = Math.floor(w / 2), hh = Math.floor(h / 2), qw = Math.floor(w / 4), qh = Math.floor(h / 4);
  return [
    { name: "full frame", x0: 0, y0: 0, x1: w, y1: h },
    { name: "top left", x0: 0, y0: 0, x1: hw, y1: hh },
    { name: "top right", x0: hw, y0: 0, x1: w, y1: hh },
    { name: "bottom left", x0: 0, y0: hh, x1: hw, y1: h },
    { name: "bottom right", x0: hw, y0: hh, x1: w, y1: h },
    { name: "centre", x0: qw, y0: qh, x1: qw + hw, y1: qh + hh },
  ];
}

/**
 * Streams RGB frames (w×h, 3 bytes a pixel) and tracks, per pixel, the last
 * luminance extreme and its direction. A pixel makes a transition when it
 * moves at least minDelta against its last direction (with the darker side
 * under maxDark), so slow fades count once, like a cut.
 */
export class FlashDetector {
  private readonly n: number;
  private readonly ext: Float32Array;
  private readonly dir: Int8Array;
  private readonly red: Uint8Array;
  private readonly regs: Region[];
  /** Per region, frame indexes that were a general / red transition. */
  private readonly trans: number[][];
  private readonly redTrans: number[][];
  frames = 0;

  constructor(readonly w: number, readonly h: number, readonly fps: number) {
    this.n = w * h;
    this.ext = new Float32Array(this.n);
    this.dir = new Int8Array(this.n);
    this.red = new Uint8Array(this.n);
    this.regs = regions(w, h);
    this.trans = this.regs.map(() => []);
    this.redTrans = this.regs.map(() => []);
  }

  push(rgb: Uint8Array): void {
    const { minDelta, maxDark, minArea } = FLASH_RULES;
    const moved = new Uint8Array(this.n);
    const redMoved = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const r = rgb[i * 3]!, g = rgb[i * 3 + 1]!, b = rgb[i * 3 + 2]!;
      const l = luminance(r, g, b);
      const red = isSaturatedRed(r, g, b) ? 1 : 0;
      if (this.frames === 0) {
        this.ext[i] = l;
        this.red[i] = red;
        continue;
      }
      if (red !== this.red[i]) redMoved[i] = 1;
      this.red[i] = red;
      const e = this.ext[i]!, d = this.dir[i]!;
      if ((d > 0 && l > e) || (d < 0 && l < e)) {
        this.ext[i] = l; // still going the same way: follow the extreme
      } else if (Math.abs(l - e) >= minDelta && Math.min(l, e) < maxDark) {
        const nd = l > e ? 1 : -1;
        if (nd !== d) moved[i] = 1;
        this.dir[i] = nd;
        this.ext[i] = l;
      }
    }
    if (this.frames > 0) {
      for (const [k, reg] of this.regs.entries()) {
        let m = 0, rm = 0, area = 0;
        for (let y = reg.y0; y < reg.y1; y++) for (let x = reg.x0; x < reg.x1; x++) {
          const i = y * this.w + x;
          area++;
          m += moved[i]!;
          rm += redMoved[i]!;
        }
        if (m / area >= minArea) this.trans[k]!.push(this.frames);
        if (rm / area >= minArea) this.redTrans[k]!.push(this.frames);
      }
    }
    this.frames++;
  }

  result(): FlashResult {
    const win = Math.max(1, Math.round(this.fps));
    const failures: FlashResult["failures"] = [];
    let worst: FlashResult["worst"] = { flashes: 0, redFlashes: 0, at: 0, region: "full frame" };
    for (const [k, reg] of this.regs.entries()) {
      const g = this.trans[k]!, r = this.redTrans[k]!;
      // Slide a one-second window over the transitions; two transitions make a flash.
      let lastFail = -Infinity;
      for (let a = 0, ra = 0, b = 0, rb = 0, s = 0; s < this.frames; s++) {
        while (a < g.length && g[a]! < s) a++;
        while (b < g.length && g[b]! < s + win) b++;
        while (ra < r.length && r[ra]! < s) ra++;
        while (rb < r.length && r[rb]! < s + win) rb++;
        const flashes = Math.floor((b - a) / 2), red = Math.floor((rb - ra) / 2);
        if (flashes > worst.flashes || (flashes === worst.flashes && red > worst.redFlashes)) worst = { flashes, redFlashes: red, at: round(s / this.fps), region: reg.name };
        if ((flashes > FLASH_RULES.maxFlashesPerSecond || red > FLASH_RULES.maxFlashesPerSecond) && s - lastFail >= win) {
          failures.push({ at: round(s / this.fps), flashes, redFlashes: red, region: reg.name });
          lastFail = s;
        }
      }
    }
    failures.sort((x, y) => x.at - y.at);
    return { frames: this.frames, fps: this.fps, worst, failures, pass: failures.length === 0 };
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Decode a video small with ffmpeg and run the flash check over every frame. */
export async function checkFlashes(video: string, fps: number, w = 64, h = 36): Promise<FlashResult> {
  const det = new FlashDetector(w, h, fps);
  const size = w * h * 3;
  await new Promise<void>((resolve, reject) => {
    const p = spawn("ffmpeg", ["-v", "error", "-i", video, "-vf", `scale=${w}:${h}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    let buf: Buffer = Buffer.alloc(0);
    let err = "";
    p.stdout.on("data", (d: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= size) {
        det.push(buf.subarray(0, size));
        buf = buf.subarray(size);
      }
    });
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.slice(-300)}`))));
  });
  return det.result();
}
