import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Contact sheets for a quick look before publishing: one frame every
 * `every` seconds, 10 across and 6 down (a page is 5 minutes at the default),
 * each frame stamped with its time.
 */
export async function contactSheets(video: string, outPattern: string, every = 5): Promise<void> {
  const stamp = "drawtext=text='%{pts\\:hms}':x=4:y=h-th-4:fontsize=14:fontcolor=white:box=1:boxcolor=black@0.6";
  const sheet = (filters: string) => run("ffmpeg", ["-y", "-v", "error", "-i", video, "-vf", filters, "-q:v", "4", outPattern]);
  const tile = `fps=1/${every},scale=192:108`;
  try {
    await sheet(`${tile},${stamp},tile=10x6:padding=2:color=black`);
  } catch {
    // ffmpeg without a usable font: same sheet, no time stamps.
    await sheet(`${tile},tile=10x6:padding=2:color=black`);
  }
}
