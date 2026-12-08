import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { FPS, LEAD_IN } from "../model.js";
import { frontPageItems, planEpisode, type EpisodeProps, type SegmentPlan, type TimedBeat } from "../timeline.js";
import { FrontPage } from "./FrontPage.js";
import { GraphScene } from "./GraphScene.js";
import { Ambient } from "./primitives.js";
import { HeadlineScene, OutroScene, QuoteScene, SourcePageScene, StatScene, TermBubble, TerminalScene } from "./scenes.js";
import { T } from "./theme.js";

const FADE_IN = 8;
const FADE_OUT = 6;

const BeatFrame: React.FC<{ tb: TimedBeat; fadeIn: boolean; fadeOut: boolean; children: React.ReactNode }> = ({ tb, fadeIn, fadeOut, children }) => {
  const frame = useCurrentFrame();
  const d = tb.durationInFrames;
  const a = fadeIn ? interpolate(frame, [0, FADE_IN], [0, 1], { extrapolateRight: "clamp" }) : 1;
  const b = fadeOut ? interpolate(frame, [d - FADE_OUT, d], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  return <AbsoluteFill style={{ opacity: Math.min(a, b) }}>{children}</AbsoluteFill>;
};

const BeatView: React.FC<{ plan: SegmentPlan; tb: TimedBeat; props: EpisodeProps }> = ({ plan, tb, props }) => {
  const seg = props.script.segments[plan.index]!;
  const b = tb.beat;
  if (plan.type === "intro")
    return (
      <FrontPage
        items={frontPageItems(props)}
        highlights={(plan.highlights ?? []).map((h) => ({ segment: h.segment, from: h.from - tb.from }))}
        week={props.script.week}
        dateRange={props.dateRange}
        logos={props.logos}
        durationInFrames={tb.durationInFrames}
      />
    );
  if (tb.index < 0) {
    if (plan.type === "outro") return <OutroScene week={props.script.week} />;
    return <HeadlineScene beat={{ ...b, title: plan.heading }} props={props} />;
  }
  switch (b.kind) {
    case "graph":
      return plan.graph ? <GraphScene seg={seg} beatIndex={tb.index} layout={plan.graph} props={props} durationInFrames={tb.durationInFrames} /> : null;
    case "source-page":
      return <SourcePageScene beat={b} props={props} />;
    case "headline":
      return <HeadlineScene beat={b} props={props} />;
    case "quote":
      return <QuoteScene beat={b} props={props} />;
    case "stat":
    case "compare":
      return <StatScene beat={b} props={props} />;
    case "terminal":
      return <TerminalScene beat={b} />;
    default:
      return null;
  }
};

export const Episode: React.FC<EpisodeProps> = (props) => {
  const plans = planEpisode(props);
  return (
    <AbsoluteFill style={{ fontFamily: T.font }}>
      <Ambient />
      {props.audioFile ? (
        <Sequence from={Math.round(LEAD_IN * FPS)}>
          <Audio src={staticFile(props.audioFile)} />
        </Sequence>
      ) : null}
      {plans.map((plan) => (
        <Sequence key={plan.index} from={plan.from} durationInFrames={plan.durationInFrames} name={plan.heading}>
          {plan.beats.map((tb, k) => {
            const prev = plan.beats[k - 1], next = plan.beats[k + 1];
            const graphRun = (x?: TimedBeat) => x?.beat.kind === "graph" && x.index >= 0;
            return (
              <Sequence key={k} from={tb.from - plan.from} durationInFrames={tb.durationInFrames} name={`${tb.beat.kind} ${tb.beat.cue}`}>
                <BeatFrame tb={tb} fadeIn={!(graphRun(tb) && graphRun(prev))} fadeOut={!(graphRun(tb) && graphRun(next)) && plan.type !== "outro"}>
                  <BeatView plan={plan} tb={tb} props={props} />
                </BeatFrame>
              </Sequence>
            );
          })}
          {plan.overlays.map((tb, k) => (
            <Sequence key={`t${k}`} from={tb.from - plan.from} durationInFrames={tb.durationInFrames}>
              <TermBubble beat={tb.beat} durationInFrames={tb.durationInFrames} />
            </Sequence>
          ))}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
