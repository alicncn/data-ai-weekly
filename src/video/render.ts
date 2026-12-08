import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { Chunk } from "./chunks.js";
import { FPS, LEAD_IN } from "./model.js";
import type { EpisodeProps } from "./timeline.js";
import type { ThumbnailProps } from "./v2/Thumbnail.js";

export interface RenderOptions {
  props: EpisodeProps;
  /** Composition to render (default "Episode"). */
  composition?: "Episode" | "StyleReel";
  /** Narration mp3 to copy into the bundle (omit for silent stills). */
  audioPath?: string;
  /** Chrome / Chromium binary; Remotion downloads its own when unset. */
  browserExecutable?: string;
  log?: (msg: string) => void;
}

/** Bundle the Remotion project (with a public dir holding only what this render needs). */
async function bundleSite(publicDir: string): Promise<string> {
  return bundle({
    entryPoint: resolve("src/video/index.ts"),
    publicDir,
    // Our sources import "./x.js" (NodeNext); let webpack find x.ts / x.tsx.
    webpackOverride: (config) => ({
      ...config,
      resolve: { ...config.resolve, extensionAlias: { ".js": [".tsx", ".ts", ".js"] } },
    }),
  });
}

/** Render the 1280×720 YouTube thumbnail to a PNG. */
export async function renderThumbnail(opts: { props: ThumbnailProps; outFile: string; browserExecutable?: string }): Promise<void> {
  if (!opts.browserExecutable) await ensureBrowser();
  const serveUrl = await bundleSite(await mkdtemp(join(tmpdir(), "daw-public-")));
  const inputProps = opts.props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: "Thumbnail", inputProps, browserExecutable: opts.browserExecutable });
  await renderStill({ serveUrl, composition, inputProps, frame: 0, output: opts.outFile, browserExecutable: opts.browserExecutable });
}

async function prepare(opts: RenderOptions) {
  if (!opts.browserExecutable) await ensureBrowser();
  const publicDir = await mkdtemp(join(tmpdir(), "daw-public-"));
  let props = opts.props;
  if (opts.audioPath) {
    const name = basename(opts.audioPath);
    await copyFile(opts.audioPath, join(publicDir, name));
    props = { ...props, audioFile: name };
  } else {
    props = { ...props, audioFile: "" };
  }
  const serveUrl = await bundleSite(publicDir);
  const inputProps = props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: opts.composition ?? "Episode", inputProps, browserExecutable: opts.browserExecutable });
  return { serveUrl, composition, inputProps };
}

/** Render the full episode to an H.264 mp4. */
export async function renderVideo(opts: RenderOptions & { outFile: string; concurrency?: number; frameRange?: [number, number] }): Promise<void> {
  const log = opts.log ?? (() => {});
  const { serveUrl, composition, inputProps } = await prepare(opts);
  log(`Rendering ${composition.durationInFrames} frames (${(composition.durationInFrames / composition.fps).toFixed(1)} s)…`);
  let last = -1;
  await renderMedia({
    serveUrl, composition, inputProps,
    codec: "h264",
    crf: 18,
    audioCodec: "aac",
    audioBitrate: "192k",
    outputLocation: opts.outFile,
    browserExecutable: opts.browserExecutable,
    // One tab by default: with several tabs Chromium sometimes paints a frame
    // as repeated tiles (seen as flashes on the zooming front page).
    concurrency: opts.concurrency ?? 1,
    ...(opts.frameRange ? { frameRange: opts.frameRange } : {}),
    chromiumOptions: { gl: (process.env.REMOTION_GL as "angle" | "swangle" | "swiftshader" | "egl" | undefined) ?? "swangle", enableMultiProcessOnLinux: process.env.REMOTION_MULTIPROCESS === "1" },
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) { last = pct; log(`  ${pct}%`); }
    },
  });
}

/** Render single frames as PNGs, for previews and the thumbnail. */
export async function renderStills(opts: RenderOptions & { frames: number[]; outDir: string; scale?: number }): Promise<string[]> {
  const { serveUrl, composition, inputProps } = await prepare(opts);
  const files: string[] = [];
  for (const frame of opts.frames) {
    const output = join(opts.outDir, `frame-${String(frame).padStart(6, "0")}.png`);
    await renderStill({ serveUrl, composition, inputProps, frame, output, scale: opts.scale ?? 1, browserExecutable: opts.browserExecutable });
    files.push(output);
  }
  return files;
}

const run = promisify(execFile);

export interface ChunkRecord { key: string; file: string; frames: number; heading: string }
export interface ChunkManifest { version: 1; chunks: ChunkRecord[] }

function readChunkManifest(dir: string): Map<string, ChunkRecord> {
  const f = join(dir, "manifest.json");
  if (!existsSync(f)) return new Map();
  const m = JSON.parse(readFileSync(f, "utf8")) as ChunkManifest;
  return new Map((m.chunks ?? []).map((c) => [c.key, c]));
}

/**
 * Render the episode piece by piece (see chunks.ts) into chunkDir, reusing
 * pieces with the same key from chunkDir or the reuse folders, then join the
 * pieces and lay the narration under them. Pieces are rendered without sound:
 * the voice is added once to the joined video, so it has no seams.
 */
export async function renderChunked(opts: RenderOptions & {
  outFile: string;
  chunks: Chunk[];
  chunkDir: string;
  reuseDirs?: string[];
  concurrency?: number;
}): Promise<{ rendered: number; reused: number }> {
  const log = opts.log ?? (() => {});
  if (!opts.audioPath) throw new Error("renderChunked needs the narration (audioPath)");
  await mkdir(opts.chunkDir, { recursive: true });
  const own = readChunkManifest(opts.chunkDir);
  const earlier = (opts.reuseDirs ?? []).map((d) => ({ dir: d, chunks: readChunkManifest(d) }));
  const records: ChunkRecord[] = [];
  const todo: Chunk[] = [];
  for (const c of opts.chunks) {
    const frames = c.frameRange[1] - c.frameRange[0] + 1;
    const file = `${c.key}.mp4`;
    const found = own.get(c.key) ?? earlier.find((e) => e.chunks.has(c.key))?.chunks.get(c.key);
    const from = [opts.chunkDir, ...earlier.map((e) => e.dir)].find((d) => existsSync(join(d, file)));
    if (found && found.frames === frames && from) {
      if (from !== opts.chunkDir) await copyFile(join(from, file), join(opts.chunkDir, file));
      log(`  reuse  ${String(c.index + 1).padStart(2, "0")} ${c.heading}`);
    } else {
      todo.push(c);
    }
    records.push({ key: c.key, file, frames, heading: c.heading });
  }
  if (todo.length) {
    // Bundle once (silent: the voice goes on after joining).
    const { serveUrl, composition, inputProps } = await prepare({ ...opts, audioPath: undefined });
    for (const c of todo) {
      const frames = c.frameRange[1] - c.frameRange[0] + 1;
      log(`  render ${String(c.index + 1).padStart(2, "0")} ${c.heading} (${(frames / FPS).toFixed(1)} s)`);
      await renderMedia({
        serveUrl, composition, inputProps,
        codec: "h264",
        crf: 18,
        muted: true,
        frameRange: c.frameRange,
        outputLocation: join(opts.chunkDir, `${c.key}.mp4`),
        browserExecutable: opts.browserExecutable,
        concurrency: opts.concurrency ?? 1,
        chromiumOptions: { gl: (process.env.REMOTION_GL as "angle" | "swangle" | "swiftshader" | "egl" | undefined) ?? "swangle", enableMultiProcessOnLinux: process.env.REMOTION_MULTIPROCESS === "1" },
      });
    }
  }
  await writeFile(join(opts.chunkDir, "manifest.json"), JSON.stringify({ version: 1, chunks: records } satisfies ChunkManifest, null, 2));

  // Join the pieces (same encoder settings, so no re-encode), then add the voice.
  const list = join(opts.chunkDir, "concat.txt");
  await writeFile(list, records.map((r) => `file '${resolve(opts.chunkDir, r.file).replace(/'/g, "'\\''")}'`).join("\n"));
  const joined = join(opts.chunkDir, "joined.mp4");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);
  const totalFrames = records.reduce((n, r) => n + r.frames, 0);
  await run("ffmpeg", [
    "-y", "-v", "error", "-i", joined, "-i", opts.audioPath,
    "-filter_complex", `[1:a]adelay=${Math.round(LEAD_IN * 1000)}:all=1,apad[a]`,
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
    "-t", (totalFrames / FPS).toFixed(3), "-movflags", "+faststart", opts.outFile,
  ]);
  await rm(joined, { force: true });
  await rm(list, { force: true });
  return { rendered: todo.length, reused: records.length - todo.length };
}
