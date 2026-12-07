import React from "react";
import { Composition } from "remotion";
import { FPS, HEIGHT, WIDTH, totalFrames, type VideoProps } from "./model.js";
import { Weekly } from "./Weekly.js";

export const Root: React.FC = () => (
  <Composition
    id="Weekly"
    component={Weekly as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS * 10}
    defaultProps={{} as Record<string, unknown>}
    calculateMetadata={({ props }) => ({ durationInFrames: totalFrames((props as unknown as VideoProps).timing) })}
  />
);
