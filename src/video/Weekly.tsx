import React from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Background, ProgressBar, TopBar } from "./components.js";
import { FPS, LEAD_IN, buildScenes, totalFrames, type Scene, type VideoProps } from "./model.js";
import { IntroScene, OutroScene, StoryScene } from "./scenes.js";

const FADE = 10;

const Fade: React.FC<{ scene: Scene; children: React.ReactNode }> = ({ scene, children }) => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [scene.durationInFrames - FADE, scene.durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: scene.type === "outro" ? 1 : out }}>{children}</AbsoluteFill>;
};

export const Weekly: React.FC<VideoProps> = ({ script, timing, audioFile, dateRange }) => {
  const scenes = buildScenes(script, timing);
  const total = totalFrames(timing);
  return (
    <AbsoluteFill>
      <Background />
      {audioFile ? (
        <Sequence from={Math.round(LEAD_IN * FPS)}>
          <Audio src={staticFile(audioFile)} />
        </Sequence>
      ) : null}
      {scenes.map((scene) => (
        <Sequence key={scene.index} from={scene.from} durationInFrames={scene.durationInFrames} name={scene.heading}>
          <Fade scene={scene}>
            {scene.type === "intro" ? (
              <IntroScene scene={scene} title={script.title} week={script.week} dateRange={dateRange} />
            ) : scene.type === "outro" ? (
              <OutroScene scene={scene} week={script.week} />
            ) : (
              <StoryScene scene={scene} />
            )}
          </Fade>
        </Sequence>
      ))}
      <TopBar week={script.week} hideBefore={scenes[0]?.durationInFrames ?? 0} hideFrom={scenes.at(-1)?.from ?? total} />
      <ProgressBar scenes={scenes} total={total} />
    </AbsoluteFill>
  );
};
