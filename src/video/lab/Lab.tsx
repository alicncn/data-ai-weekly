import React from "react";
import { AbsoluteFill, Composition, Sequence } from "remotion";
import { FPS, HEIGHT, WIDTH } from "../model.js";
import "../v2/fonts.js";
import { FigureScene, type FigureSceneProps } from "../v2/FigureScene.js";
import { Bumper, DotField, EmbeddingCloud, Streamlines } from "../v2/procedural.js";
import { T } from "../v2/theme.js";
import { labFrames, SHOTS } from "./shots.js";

/**
 * "Variety lab": a short silent preview of the free, code-drawn visuals
 * (procedural backdrops, the embedding cloud, the paper-figure scene).
 * Separate from the Episode so it can be tried without touching it.
 */
export interface LabProps { figure: FigureSceneProps }

const Over: React.FC<{ kicker: string; title: string }> = ({ kicker, title }) => (
  <AbsoluteFill style={{ justifyContent: "flex-end", padding: "0 120px 120px" }}>
    <div style={{ fontFamily: T.mono, fontSize: 28, color: T.tones.neutral.value, letterSpacing: "0.16em", textTransform: "uppercase" }}>{kicker}</div>
    <div style={{ fontFamily: T.display, fontWeight: 700, fontSize: 78, color: T.ink, maxWidth: 1300, lineHeight: 1.05, marginTop: 10 }}>{title}</div>
  </AbsoluteFill>
);

export const Lab: React.FC<LabProps> = ({ figure }) => {
  let from = 0;
  const seq = SHOTS.map((s) => {
    const d = Math.round(s.d * FPS);
    const at = from;
    from += d;
    const body =
      s.id === "bumper" ? <Bumper index={2} kicker="Top story" title="Open-weight models catch up" mood="neutral" /> :
      s.id === "dots" ? <><DotField mood="good" /><Over kicker="Backdrop · DotField" title="Calm motion behind headline cards" /></> :
      s.id === "streams" ? <><Streamlines mood="risk" /><Over kicker="Backdrop · Streamlines" title="Data in motion, no stock footage" /></> :
      s.id === "cloud" ? <EmbeddingCloud labels={["sports", "finance", "code", "medicine"]} queryLabel={'"best SQL linter?"'} queryAt={75} /> :
      <FigureScene {...figure} />;
    return <Sequence key={s.id} from={at} durationInFrames={d}>{body}</Sequence>;
  });
  return <AbsoluteFill style={{ backgroundColor: T.bg }}>{seq}</AbsoluteFill>;
};

export const LabRoot: React.FC = () => (
  <Composition
    id="Lab"
    component={Lab as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={labFrames(FPS)}
    defaultProps={{} as Record<string, unknown>}
  />
);
