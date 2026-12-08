import { copyFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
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
