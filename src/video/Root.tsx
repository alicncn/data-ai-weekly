import React from "react";
import { Composition } from "remotion";
import { FPS, HEIGHT, WIDTH } from "./model.js";
import { totalFramesFor, type EpisodeProps } from "./timeline.js";
import "./v2/fonts.js";
import { Episode } from "./v2/Episode.js";
import { reelFrames, StyleReel } from "./v2/Reel.js";
import { THUMB_H, THUMB_W, Thumbnail } from "./v2/Thumbnail.js";

export const Root: React.FC = () => (
  <>
  <Composition
    id="Episode"
    component={Episode as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS * 10}
    defaultProps={{} as Record<string, unknown>}
    calculateMetadata={({ props }) => ({ durationInFrames: totalFramesFor((props as unknown as EpisodeProps).timing) })}
  />
  <Composition
    id="StyleReel"
    component={StyleReel as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={reelFrames(FPS)}
    defaultProps={{} as Record<string, unknown>}
  />
  <Composition
    id="Thumbnail"
    component={Thumbnail as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={THUMB_W}
    height={THUMB_H}
    durationInFrames={1}
    defaultProps={{ lines: [{ text: "Data & AI" }, { text: "this week", accent: true }], logos: [], week: "" } as Record<string, unknown>}
  />
  </>
);
