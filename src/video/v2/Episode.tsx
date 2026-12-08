import React from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/space-grotesk";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { FPS, LEAD_IN } from "../model.js";
import { planEpisode, totalFramesFor, type EpisodeProps, type SegmentPlan, type TimedBeat } from "../timeline.js";
import { GraphScene } from "./GraphScene.js";
import { Ambient, ChapterChip } from "./primitives.js";
import { HeadlineScene, MetalTitle, OutroScene, QuoteScene, SourcePageScene, StatScene, TermBubble, TerminalScene } from "./scenes.js";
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
  if (tb.index < 0) {
    if (plan.type === "intro") return <MetalTitle lines={["Data & AI", "Weekly"]} sub={[props.script.week, props.dateRange].filter(Boolean).join(" · ")} />;
    if (plan.type === "outro") return <OutroScene week={props.script.week} />;
    return <HeadlineScene beat={b} props={props} chapter={{ label: plan.label, heading: plan.heading }} />;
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

const Progress: React.FC<{ plans: SegmentPlan[]; total: number }> = ({ plans, total }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: 80, right: 80, bottom: 44, display: "flex", gap: 5, height: 5 }}>
      {plans.map((s) => {
        const fill = interpolate(frame, [s.from, s.from + s.durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        return (
          <div key={s.index} style={{ flexGrow: s.durationInFrames / total, flexBasis: 0, borderRadius: 3, background: "rgba(255,255,255,0.10)", overflow: "hidden" }}>
            <div style={{ width: `${fill * 100}%`, height: "100%", background: "linear-gradient(90deg, #7A4DF0, #3FD3C1)" }} />
          </div>
        );
      })}
    </div>
  );
};

export const Episode: React.FC<EpisodeProps> = (props) => {
  const plans = planEpisode(props);
  const total = totalFramesFor(props.timing);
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
          {!["intro", "outro", "cold-open"].includes(plan.type) && <ChapterChip label={plan.label} heading={plan.heading} />}
        </Sequence>
      ))}
      <Progress plans={plans} total={total} />
    </AbsoluteFill>
  );
};
