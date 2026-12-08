import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import type { Beat } from "../../script/schema.js";
import { FPS, LEAD_IN } from "../model.js";
import { frontPageItems, planEpisode, type EpisodeProps, type SegmentPlan, type TimedBeat } from "../timeline.js";
import { BatchingNoise, CacheTTL, EngineSwap, MoERouting, Quantization, ZeroETL } from "./concepts.js";
import { FigureScene } from "./FigureScene.js";
import { FrontPage } from "./FrontPage.js";
import { GraphScene } from "./GraphScene.js";
import { Backdrop, Drift, Shot, type BackdropKind, type Cut } from "./motion.js";
import { DotField, EmbeddingCloud, Streamlines } from "./procedural.js";
import { HeadlineScene, OutroScene, QuoteScene, SourcePageScene, StatScene, TermBubble } from "./scenes.js";
import { T } from "./theme.js";
import { BarRace, BeforeAfter, DataFlow, KineticText, LayerStack, LogoClash, ModelCard, PhonePost, TimelineScene } from "./variety.js";

/** Frames each beat overlaps the next, for its transition. */
const OVERLAP = 10;
type SegBackdrop = BackdropKind | "dotfield" | "streamlines";
const BACKDROPS: SegBackdrop[] = ["grid", "dotfield", "dots", "waves", "streamlines", "particles"];

/** Segment background: the CSS textures, or a code-drawn noise field kept dim behind the beats. */
const SegmentBackdrop: React.FC<{ kind: SegBackdrop; hue: number }> = ({ kind, hue }) =>
  kind === "dotfield" ? <DotField opacity={0.55} speed={0.6} seed={hue} /> :
  kind === "streamlines" ? <Streamlines opacity={0.45} speed={0.5} count={110} seed={hue} /> :
  <Backdrop kind={kind} hue={hue} />;
const HUES = [255, 200, 170, 280, 20, 230, 300, 45];
const CUTS: Cut[] = ["fade", "whip", "zoom", "wipe", "push"];

/** A stable, varied transition for a beat (never the same twice in a row). */
const cutFor = (seg: number, k: number): Cut => CUTS[(seg * 2 + k) % CUTS.length]!;

const ConceptView: React.FC<{ b: Beat; props: EpisodeProps }> = ({ b, props }) => {
  const c = b.concept!;
  switch (c.name) {
    case "moe": {
      // Draw at most 8 experts; real counts (e.g. 8 of 256) go in the caption.
      const experts = c.experts ?? 8, shown = Math.min(experts, 8);
      const active = Math.max(1, Math.min(shown - 1, Math.round(((c.active ?? 2) / experts) * shown)));
      return <MoERouting experts={shown} active={active} total={c.total} activeLabel={c.activeLabel} caption={c.caption} />;
    }
    case "quantization":
      return <Quantization steps={c.steps?.length ? c.steps : undefined} caption={c.caption} />;
    case "batching-noise":
      return <BatchingNoise runs={c.runs ?? 6} same={c.same ?? 2} stat={c.stat} caption={c.caption} />;
    case "cache-ttl":
      return <CacheTTL a={c.a!} b={c.b!} gapMinutes={c.gapMinutes} logos={props.logos} caption={c.caption} />;
    case "zero-etl":
      return <ZeroETL from={c.from!} to={c.to!} middle={c.middle} logos={props.logos} caption={c.caption} />;
    case "engine-swap":
      return <EngineSwap service={c.service!} oldEngine={c.oldEngine!} newEngine={c.newEngine!} gain={c.gain} logos={props.logos} caption={c.caption} />;
  }
};

const BeatView: React.FC<{ plan: SegmentPlan; tb: TimedBeat; props: EpisodeProps }> = ({ plan, tb, props }) => {
  const seg = props.script.segments[plan.index]!;
  const b = tb.beat;
  const L = props.logos;
  if (plan.type === "intro")
    return (
      <FrontPage
        items={frontPageItems(props)}
        highlights={(plan.highlights ?? []).map((h) => ({ segment: h.segment, from: h.from - tb.from }))}
        week={props.script.week}
        dateRange={props.dateRange}
        logos={L}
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
      // The whole window stays in view: zooming in read like a glitch.
      return <SourcePageScene beat={b} props={props} />;
    case "headline":
      return <HeadlineScene beat={b} props={props} />;
    case "quote":
      return <QuoteScene beat={b} props={props} />;
    case "stat":
    case "compare":
      return <StatScene beat={b} props={props} />;
    case "kinetic":
      return <KineticText lines={(b.lines ?? []).map((l, i, all) => ({ text: l.text, accent: l.accent, small: all.length === 3 && i === 1 && l.text.length > 12 }))} />;
    case "clash":
      return <LogoClash left={b.left!} right={b.right!} mode={b.mode} caption={b.title} logos={L} />;
    case "flow":
      return <DataFlow nodes={(b.nodes ?? []).slice(0, 4).map((n) => ({ name: n.entity ?? n.label, ...(n.value ? { note: n.value } : {}) }))} label={b.title} logos={L} />;
    case "before-after":
      return <BeforeAfter before={b.before!} after={b.after!} logos={L} />;
    case "bars":
      return <BarRace title={b.title ?? ""} unit={b.unit} rows={(b.bars ?? []).slice(0, 5)} logos={L} />;
    case "timeline":
      return <TimelineScene title={b.title ?? ""} events={(b.events ?? []).slice(0, 5)} logos={L} />;
    case "model-card":
      return <ModelCard name={b.title!} entity={b.entity} tag={b.tag} rows={(b.rows ?? []).slice(0, 6)} logos={L} />;
    case "stack": {
      const layers = (b.layers ?? []).slice(0, 4);
      return <LayerStack title={b.title} layers={layers} focus={Math.max(0, layers.findIndex((l) => l.label === b.focus))} logos={L} />;
    }
    case "post": {
      const s = props.sources[b.sourceUrl ?? ""];
      return (
        <PhonePost author={b.quote!.speaker} handle={s ? `${s.domain}${s.path}`.slice(0, 40) : ""} entity={b.entity ?? s?.sourceName} text={b.quote!.text} highlight={b.highlight} logos={L}
          stats={`Redrawn from the source${s?.publishedAt ? ` · ${new Date(s.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : ""}`}
          side={b.title ? <div style={{ width: 620, color: T.ink, fontFamily: T.display, fontSize: 60, fontWeight: 750, lineHeight: 1.15 }}>{b.title}</div> : undefined} />
      );
    }
    case "concept":
      return <ConceptView b={b} props={props} />;
    case "embedding": {
      const e = b.embedding!;
      return <EmbeddingCloud labels={e.labels.slice(0, 4)} queryLabel={`"${e.query}"`} queryAt={Math.min(75, Math.round(tb.durationInFrames * 0.35))} seed={plan.index + 3} />;
    }
    case "figure": {
      const f = b.figure!;
      return f.src ? <FigureScene src={f.src} label={f.label} caption={b.title} credit={f.credit ?? `${f.label} · arXiv:${f.paper}`} aspect={f.aspect} unmodified={f.unmodified} /> : null;
    }
    default:
      return null;
  }
};

export const Episode: React.FC<EpisodeProps> = (props) => {
  const plans = planEpisode(props);
  return (
    <AbsoluteFill style={{ fontFamily: T.font, background: T.bg }}>
      {props.audioFile ? (
        <Sequence from={Math.round(LEAD_IN * FPS)}>
          <Audio src={staticFile(props.audioFile)} />
        </Sequence>
      ) : null}
      {plans.map((plan) => {
        const last = plan.index === plans.length - 1;
        const segD = plan.durationInFrames + (last ? 0 : OVERLAP);
        return (
          <Sequence key={plan.index} from={plan.from} durationInFrames={segD} name={plan.heading}>
            {plan.type !== "intro" && (
              <Shot d={segD} cutIn="fade" cutOut="cut" overlap={OVERLAP}>
                <SegmentBackdrop kind={BACKDROPS[plan.index % BACKDROPS.length]!} hue={HUES[plan.index % HUES.length]!} />
              </Shot>
            )}
            {plan.beats.map((tb, k) => {
              const prev = plan.beats[k - 1], next = plan.beats[k + 1];
              const graphRun = (x?: TimedBeat) => x?.beat.kind === "graph" && x.index >= 0;
              // A graph that keeps building stays put; everything else changes shot.
              const cutIn: Cut = k === 0 ? "fade" : graphRun(tb) && graphRun(prev) ? "cut" : cutFor(plan.index, k);
              const cutOut: Cut = graphRun(tb) && graphRun(next) ? "cut" : next ? cutFor(plan.index, k + 1) : "fade";
              const d = tb.durationInFrames + (next || !last ? OVERLAP : 0);
              const hold = graphRun(tb) && (graphRun(prev) || graphRun(next));
              return (
                <Sequence key={k} from={tb.from - plan.from} durationInFrames={d} name={`${tb.beat.kind} ${tb.beat.cue}`}>
                  <Shot d={d} cutIn={hold && graphRun(prev) ? "cut" : cutIn} cutOut={cutOut} overlap={hold ? 1 : OVERLAP}>
                    <Drift kind={plan.type === "intro" || ["graph", "source-page"].includes(tb.beat.kind) ? "none" : (["push", "pan", "tilt"] as const)[k % 3]!} d={d}>
                      <BeatView plan={plan} tb={tb} props={props} />
                    </Drift>
                  </Shot>
                </Sequence>
              );
            })}
            {plan.overlays.map((tb, k) => (
              <Sequence key={`t${k}`} from={tb.from - plan.from} durationInFrames={tb.durationInFrames}>
                <TermBubble beat={tb.beat} durationInFrames={tb.durationInFrames} />
              </Sequence>
            ))}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
