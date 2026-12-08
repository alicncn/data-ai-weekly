import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { frontPageItems, type EpisodeProps } from "../timeline.js";
import { BatchingNoise, CacheTTL, EngineSwap, FocusZoom, MoERouting, Quantization, ZeroETL } from "./concepts.js";
import { FrontPage } from "./FrontPage.js";
import { Backdrop, Drift, Shot, type BackdropKind, type Cut } from "./motion.js";
import { OutroScene, SourcePageScene } from "./scenes.js";
import { T } from "./theme.js";
import { BarRace, BeforeAfter, KineticText, LayerStack, LogoClash, ModelCard, PhonePost, TimelineScene } from "./variety.js";

/**
 * Silent style reel: every new scene kind, concept animation, transition and
 * backdrop once, on W50 material, so the look can be judged before the
 * script is written for it. Data here is hand-picked from W50's sources.
 */

const OVERLAP = 12;

interface ShotDef {
  name: string;
  seconds: number;
  backdrop?: BackdropKind;
  hue?: number;
  cutIn?: Cut;
  cutOut?: Cut;
  drift?: "push" | "pan" | "tilt" | "none";
  render: (p: EpisodeProps, frames: number) => React.ReactNode;
}

const ATHENA = "https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-athena-now-powered-by-duckdb";
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
const dateOf = (p: EpisodeProps, heading: string) => {
  const seg = p.script.segments.find((s) => s.heading === heading);
  return fmt(seg?.references.map((u) => p.sources[u]?.publishedAt).find(Boolean));
};

export const REEL_ENTITIES = [
  "DuckDB", "Amazon Athena", "Athena engine v3", "Qwen", "Hugging Face", "Kimi", "Amazon Ergo", "Amazon Aurora", "Apache Iceberg",
  "Claude", "OpenAI", "Google Gemini", "NVIDIA", "vLLM", "Microsoft Azure", "Amazon S3",
];

export const SHOTS: ShotDef[] = [
  {
    name: "Front page", seconds: 14, cutIn: "fade", cutOut: "zoom", drift: "none",
    render: (p, frames) => {
      const items = frontPageItems(p);
      const main = items.filter((i) => i.size !== "small");
      const small = items.filter((i) => i.size === "small");
      const order = [...main, small[0]].filter(Boolean);
      return (
        <FrontPage items={items} week={p.script.week} dateRange={p.dateRange} logos={p.logos} durationInFrames={frames}
          highlights={order.map((it, k) => ({ segment: it!.segment, from: 110 + k * 54 }))} />
      );
    },
  },
  { name: "Logo clash", seconds: 4, backdrop: "particles", hue: 255, cutIn: "zoom", cutOut: "whip", render: (p) => <LogoClash left="DuckDB" right="Amazon Athena" caption="Athena now runs on DuckDB" logos={p.logos} /> },
  { name: "Engine swap", seconds: 5, backdrop: "grid", hue: 200, cutIn: "whip", cutOut: "wipe", render: (p) => <EngineSwap service="Amazon Athena" oldEngine="Athena engine v3" newEngine="DuckDB" gain="up to 2x" caption="AWS claims up to 2x faster, up to 50% cheaper" logos={p.logos} /> },
  {
    name: "Source page zoom", seconds: 5, backdrop: "dots", hue: 230, cutIn: "wipe", cutOut: "fade", drift: "none",
    render: (p) => <FocusZoom x={620} y={430} at={40} to={1.9}><SourcePageScene beat={{ cue: "", kind: "source-page", sourceUrl: ATHENA, highlight: "powered by DuckDB" }} props={p} /></FocusZoom>,
  },
  { name: "Kinetic type", seconds: 3.6, backdrop: "plain", hue: 20, cutIn: "cut", cutOut: "cut", drift: "none", render: () => <KineticText lines={[{ text: "1.1 trillion" }, { text: "parameters", small: true }, { text: "55B active", accent: true }]} gap={16} /> },
  { name: "MoE routing", seconds: 5.5, backdrop: "waves", hue: 170, cutIn: "zoom", cutOut: "push", render: () => <MoERouting experts={8} active={2} total="~35B" activeLabel="~3.8B" caption="Qwen 4: only a small slice of the model runs per token" /> },
  {
    name: "Model card", seconds: 5.5, backdrop: "dots", hue: 280, cutIn: "push", cutOut: "fade",
    render: (p) => <ModelCard name="Qwen4-35B-A3B" entity="Qwen" tag="Apache 2.0" logos={p.logos} rows={[{ k: "Architecture", v: "Mixture of experts" }, { k: "Total parameters", v: "~35B" }, { k: "Active per token", v: "~3.8B" }, { k: "Context window", v: "1M tokens" }, { k: "Input", v: "text · image · video" }, { k: "Formats", v: "BF16 · FP8 · GGUF" }]} />,
  },
  { name: "Quantization", seconds: 5, backdrop: "grid", hue: 300, cutIn: "fade", cutOut: "whip", render: () => <Quantization steps={[{ label: "BF16", bits: 16 }, { label: "FP8", bits: 8 }, { label: "GGUF 4-bit", bits: 4 }]} caption="Same model, a fraction of the memory" /> },
  {
    name: "Bar race", seconds: 5, backdrop: "plain", hue: 10, cutIn: "whip", cutOut: "wipe",
    render: (p) => <BarRace title="Graded answers that flipped, at most" unit="%" logos={p.logos} rows={[{ label: "Different GPU", value: 5.0, entity: "NVIDIA", highlight: true }, { label: "Cold compile cache", value: 4.7, entity: "vLLM" }, { label: "Shuffled request order", value: 4.6, entity: "vLLM" }]} />,
  },
  {
    name: "Timeline", seconds: 5, backdrop: "particles", hue: 210, cutIn: "wipe", cutOut: "zoom",
    render: (p) => <TimelineScene title="One week of releases" logos={p.logos} events={[
      { date: dateOf(p, "Amazon Ergo: open weights for coding agents"), label: "Amazon Ergo", entity: "Amazon Ergo" },
      { date: dateOf(p, "Athena now runs on DuckDB"), label: "Athena on DuckDB", entity: "DuckDB" },
      { date: dateOf(p, "Aurora PostgreSQL to Iceberg, no pipelines"), label: "Aurora → Iceberg", entity: "Amazon Aurora" },
      { date: dateOf(p, "Qwen 4 starts small enough to run locally"), label: "Qwen 4", entity: "Qwen" },
    ]} />,
  },
  { name: "Zero-ETL", seconds: 4.6, backdrop: "grid", hue: 180, cutIn: "zoom", cutOut: "push", render: (p) => <ZeroETL from="Amazon Aurora" to="Apache Iceberg" middle="CDC pipeline" caption="Aurora to Iceberg, no pipeline to run" logos={p.logos} /> },
  {
    name: "Before / after", seconds: 5, backdrop: "dots", hue: 160, cutIn: "push", cutOut: "fade",
    render: (p) => <BeforeAfter logos={p.logos} before={{ title: "Your own CDC job", steps: ["Capture changes", "Load into Iceberg", "Fix schema drift by hand"] }} after={{ title: "Aurora → S3 Tables", steps: ["Pick cluster, bucket, tables", "Changes land in minutes", "Deletes and schema changes too"] }} />,
  },
  { name: "Cache TTL", seconds: 5.5, backdrop: "waves", hue: 20, cutIn: "fade", cutOut: "whip", render: (p) => <CacheTTL a={{ name: "Claude", minutes: 5, entity: "Claude" }} b={{ name: "GPT", minutes: 30, entity: "OpenAI" }} gapMinutes={12} logos={p.logos} caption="Expired caches: 23.1% of the Claude bill, 9.3% on GPT" /> },
  { name: "Batching noise", seconds: 5, backdrop: "plain", hue: 50, cutIn: "whip", cutOut: "zoom", render: () => <BatchingNoise runs={6} same={2} stat="32%" caption="Temperature zero is not the same as repeatable" /> },
  {
    name: "Layer stack", seconds: 5, backdrop: "particles", hue: 265, cutIn: "zoom", cutOut: "wipe", drift: "none",
    render: (p) => <LayerStack title="A data stack built for agents" logos={p.logos} focus={1} layers={[{ label: "Storage", entity: "Apache Iceberg" }, { label: "Engine", entity: "DuckDB" }, { label: "Agents", entity: "Claude" }]} />,
  },
  {
    name: "Phone post", seconds: 5, backdrop: "dots", hue: 45, cutIn: "wipe", cutOut: "fade",
    render: (p) => <PhonePost author="Hugging Face blog" handle="huggingface.co/blog/qwen4" entity="Hugging Face" logos={p.logos}
      text="Qwen4-35B-A3B: about 35B parameters, only about 3.8B active per token, with a native one-million-token context window."
      highlight="only about 3.8B active per token" stats="Redrawn from the source · Dec 2026"
      side={<div style={{ width: 620, color: T.ink, fontFamily: T.display, fontSize: 64, fontWeight: 750, lineHeight: 1.15 }}>Small enough<br />to run <span style={{ color: "#7DF0DF" }}>on your own</span><br />hardware?</div>} />,
  },
  { name: "Outro", seconds: 4, backdrop: "grid", hue: 255, cutIn: "fade", cutOut: "fade", drift: "none", render: (p) => <OutroScene week={p.script.week} /> },
];

export function reelTimeline(fps: number) {
  let at = 0;
  return SHOTS.map((s, i) => {
    const d = Math.round(s.seconds * fps) + (i < SHOTS.length - 1 ? OVERLAP : 0);
    const out = { shot: s, from: at, d };
    at += d - OVERLAP;
    return out;
  });
}

export const reelFrames = (fps: number) => {
  const t = reelTimeline(fps).at(-1)!;
  return t.from + t.d;
};

export const StyleReel: React.FC<EpisodeProps> = (p) => (
  <AbsoluteFill style={{ background: T.bg, fontFamily: T.font }}>
    {reelTimeline(30).map(({ shot, from, d }) => (
      <Sequence key={shot.name} from={from} durationInFrames={d} name={shot.name}>
        <Shot d={d} cutIn={shot.cutIn} cutOut={shot.cutOut} overlap={OVERLAP}>
          {shot.backdrop && <Backdrop kind={shot.backdrop} hue={shot.hue} />}
          <Drift kind={shot.drift ?? "push"} d={d}>{shot.render(p, d)}</Drift>
        </Shot>
      </Sequence>
    ))}
  </AbsoluteFill>
);
