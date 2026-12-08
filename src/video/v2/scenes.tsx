import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import type { Beat } from "../../script/schema.js";
import type { EpisodeProps, SourceInfo } from "../timeline.js";
import { countUp } from "./GraphScene.js";
import { Badge, BrowserWindow, Highlighted, useAppear, useProgress, useRamp } from "./primitives.js";
import { T, tone } from "./theme.js";

/** Cut text at a sentence or word boundary, with an ellipsis. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = cut.lastIndexOf(". ");
  if (sentence > max * 0.6) return cut.slice(0, sentence + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";

/** Publisher logo for a source, by its name (falls back to a monogram). */
const publisherLogo = (props: EpisodeProps, s: SourceInfo) => props.logos[s.sourceName];

/** A source page redrawn in a browser window, with its key phrase highlighted. */
export const SourcePageScene: React.FC<{ beat: Beat; props: EpisodeProps }> = ({ beat, props }) => {
  const frame = useCurrentFrame();
  const s = props.sources[beat.sourceUrl ?? ""];
  const win = useAppear(0, 60);
  if (!s) return null;
  const zoom = interpolate(frame, [0, 240], [1, 1.06], { extrapolateRight: "clamp" });
  const summary = clip(s.summary ?? "", 330);
  const highlightInTitle = beat.highlight && s.title.toLowerCase().includes(beat.highlight.toLowerCase());
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingTop: 70 }}>
      <div style={{ ...win, transform: `${win.transform} scale(${zoom})` }}>
        <BrowserWindow url={`${s.domain}${s.path}`} tab={s.sourceName} tabIcon={<Badge logo={publisherLogo(props, s)} size={24} />} width={1560} height={800}>
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, #1b2030, #151925)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 76, background: "#10131c", display: "flex", alignItems: "center", gap: 18, padding: "0 56px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <Badge logo={publisherLogo(props, s)} size={40} />
            <div style={{ fontFamily: T.font, fontWeight: 700, fontSize: 26, color: T.ink, letterSpacing: "0.04em" }}>{s.sourceName}</div>
          </div>
          <div style={{ position: "absolute", left: 96, right: 420, top: 130, fontFamily: T.font }}>
            <div style={{ color: T.muted, fontSize: 20 }}>{s.domain} › {s.path.split("/").filter(Boolean).slice(0, 2).join(" › ")}</div>
            <div style={{ marginTop: 22, color: T.ink, fontSize: 52, fontWeight: 700, lineHeight: 1.18, letterSpacing: "-0.01em" }}>
              <Highlighted text={s.title} phrase={highlightInTitle ? beat.highlight : undefined} at={22} />
            </div>
            <div style={{ marginTop: 34, color: T.soft, fontSize: 27, lineHeight: 1.55 }}>
              <Highlighted text={summary} phrase={highlightInTitle ? undefined : beat.highlight} at={22} />
            </div>
          </div>
          <div style={{ position: "absolute", right: 70, top: 150, width: 300, fontFamily: T.font }}>
            <div style={{ height: 170, borderRadius: 12, background: "linear-gradient(135deg, #2a3a8a, #1b2560)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Badge logo={publisherLogo(props, s)} size={76} />
            </div>
            {s.publishedAt && (
              <>
                <div style={{ marginTop: 30, color: T.muted, fontSize: 17, letterSpacing: "0.12em" }}>PUBLISHED</div>
                <div style={{ marginTop: 6, color: T.ink, fontSize: 23, fontWeight: 600 }}>{fmtDate(s.publishedAt)}</div>
              </>
            )}
          </div>
          {/* Soft fade at the bottom, as if the page continues. */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 140, background: "linear-gradient(transparent, #151925)" }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: frame < 6 ? 1 : 0 }} />
        </BrowserWindow>
      </div>
    </AbsoluteFill>
  );
};

const SourceLine: React.FC<{ s?: SourceInfo; extra?: string }> = ({ s, extra }) => (
  <div style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
    <div style={{ height: 1, background: "rgba(255,255,255,0.12)" }} />
    <div style={{ marginTop: 16, color: T.muted, fontFamily: T.display, fontSize: 21 }}>
      {[s?.sourceName, extra, fmtDate(s?.publishedAt)].filter(Boolean).join(" · ")}
    </div>
  </div>
);

/** Minimal headline card (also the chapter card when `chapter` is set). */
export const HeadlineScene: React.FC<{ beat: Beat; props: EpisodeProps; chapter?: { label: string; heading: string } }> = ({ beat, props, chapter }) => {
  const s = props.sources[beat.sourceUrl ?? ""];
  const kicker = useAppear(0, 12);
  const head = useAppear(6, 24);
  const body = useAppear(16, 18);
  const title = chapter ? chapter.heading : beat.title ?? s?.title ?? "";
  return (
    <AbsoluteFill style={{ padding: "0 230px", justifyContent: "center" }}>
      <div style={{ position: "relative", height: 640 }}>
        <div style={{ ...kicker, color: "#F5C84A", fontFamily: T.display, fontWeight: 700, fontSize: 22, letterSpacing: "0.22em", textTransform: "uppercase" }}>
          {chapter ? chapter.label : "Data & AI Weekly"}
        </div>
        <div style={{ ...head, marginTop: 26, color: T.ink, fontFamily: T.display, fontWeight: 700, fontSize: title.length > 80 ? 64 : 78, lineHeight: 1.12, letterSpacing: "-0.01em" }}>
          <Highlighted text={title} phrase={beat.highlight} at={26} color={T.markerBlue} ink="#fff" />
        </div>
        {!chapter && s?.summary && (
          <div style={{ ...body, marginTop: 34, color: T.soft, fontFamily: T.display, fontSize: 30, lineHeight: 1.5, maxWidth: 1350 }}>
            {clip(s.summary, 260)}
          </div>
        )}
        {!chapter && <SourceLine s={s} />}
      </div>
    </AbsoluteFill>
  );
};

export const QuoteScene: React.FC<{ beat: Beat; props: EpisodeProps }> = ({ beat, props }) => {
  const s = props.sources[beat.sourceUrl ?? ""];
  const lead = useAppear(0, 12);
  const q = useAppear(10, 20);
  if (!beat.quote) return null;
  return (
    <AbsoluteFill style={{ padding: "0 230px", justifyContent: "center" }}>
      <div style={{ position: "relative", height: 600 }}>
        <div style={{ ...lead, color: T.soft, fontFamily: T.display, fontSize: 36, lineHeight: 1.45 }}>{beat.quote.speaker}:</div>
        <div style={{ ...q, marginTop: 30, color: T.ink, fontFamily: T.display, fontWeight: 600, fontSize: beat.quote.text.length > 160 ? 46 : 58, lineHeight: 1.3 }}>
          <Highlighted text={`“${beat.quote.text}”`} phrase={beat.highlight ?? beat.quote.text} at={28} color={T.markerBlue} ink="#fff" duration={22} />
        </div>
        <SourceLine s={s} />
      </div>
    </AbsoluteFill>
  );
};

/** Numbers counting up in cards, tied to an entity pill (stat), or side by side with bars (compare). */
export const StatScene: React.FC<{ beat: Beat; props: EpisodeProps }> = ({ beat, props }) => {
  const stats = (beat.stats ?? []).slice(0, 3);
  const max = Math.max(...stats.map((x) => Math.abs(x.value)), 1);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 70 }}>
        {stats.map((x, i) => <StatRow key={i} i={i} stat={x} frac={beat.kind === "compare" ? Math.abs(x.value) / max : undefined} props={props} />)}
      </div>
    </AbsoluteFill>
  );
};

const StatRow: React.FC<{ i: number; stat: NonNullable<Beat["stats"]>[number]; frac?: number; props: EpisodeProps }> = ({ i, stat, frac, props }) => {
  const appear = useAppear(4 + i * 12, 30);
  const count = useProgress(14 + i * 12, 45);
  const line = useRamp(10 + i * 12, 26 + i * 12);
  const tn = tone(stat.tone);
  const decimals = String(stat.value).split(".")[1]?.length ?? 0;
  const value = `${stat.prefix ? `${stat.prefix} ` : ""}${countUp(stat.value.toFixed(decimals), count)}${stat.suffix ?? ""}`;
  const logo = stat.entity ? props.logos[stat.entity] : undefined;
  return (
    <div style={{ ...appear, display: "flex", alignItems: "center", fontFamily: T.font }}>
      {stat.entity && (
        <>
          <div style={{ width: 360, height: 80, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14px 0 26px", background: `linear-gradient(100deg, ${T.tones.neutral.from}, ${T.tones.neutral.to})`, boxShadow: `0 0 40px ${T.tones.neutral.glow}`, border: "1.5px solid rgba(255,255,255,0.22)" }}>
            <div style={{ color: "#fff", fontSize: 30, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{logo?.title ?? stat.entity}</div>
            <Badge logo={logo} size={54} />
          </div>
          <svg width={110} height={20}><line x1={6} y1={10} x2={6 + 98 * line} y2={10} stroke="rgba(220,215,255,0.75)" strokeWidth={3} strokeDasharray="8 7" /></svg>
        </>
      )}
      <div style={{ width: 640, borderRadius: 22, overflow: "hidden", background: T.panel, border: "1.5px solid rgba(255,255,255,0.14)", boxShadow: `0 0 50px ${tn.glow}` }}>
        <div style={{ height: 70, display: "flex", alignItems: "center", padding: "0 26px", background: `linear-gradient(100deg, ${tn.from}, ${tn.to})`, color: "#fff", fontSize: 27, fontWeight: 600 }}>{stat.label}</div>
        <div style={{ padding: "22px 26px 26px" }}>
          <div style={{ color: tn.value, fontFamily: T.display, fontSize: 64, fontWeight: 700 }}>{value}</div>
          {frac !== undefined && (
            <div style={{ marginTop: 14, height: 12, borderRadius: 6, background: "rgba(255,255,255,0.08)" }}>
              <div style={{ width: `${frac * count * 100}%`, height: "100%", borderRadius: 6, background: `linear-gradient(90deg, ${tn.from}, ${tn.to})` }} />
            </div>
          )}
          {stat.note && <div style={{ marginTop: 12, color: T.muted, fontSize: 20 }}>{stat.note}</div>}
        </div>
      </div>
    </div>
  );
};

/** A command or code typed into a terminal window, key token boxed. */
export const TerminalScene: React.FC<{ beat: Beat }> = ({ beat }) => {
  const frame = useCurrentFrame();
  const win = useAppear(0, 40);
  if (!beat.code) return null;
  const text = beat.code.lines.join("\n");
  const typed = Math.floor(interpolate(frame, [12, 12 + text.length * 0.9], [0, text.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const shown = text.slice(0, typed);
  const hl = beat.code.highlight;
  const done = typed >= text.length;
  const parts = done && hl && shown.includes(hl) ? shown.split(hl) : [shown];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ ...win, width: 1300, borderRadius: 20, background: "#11131b", border: "2px solid #2e3242", boxShadow: "0 40px 120px rgba(0,0,0,0.6)", overflow: "hidden" }}>
        <div style={{ height: 58, display: "flex", alignItems: "center", gap: 10, padding: "0 22px", background: "#1a1d28", color: T.soft, fontFamily: T.font, fontSize: 22 }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c }} />)}
          <span style={{ marginLeft: 16 }}>▹ {beat.code.title}</span>
        </div>
        <pre style={{ margin: 0, padding: "36px 40px 46px", color: "#D7DCEB", fontFamily: T.mono, fontSize: 30, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
          {parts.map((p, i) => (
            <React.Fragment key={i}>
              {p}
              {i < parts.length - 1 && <span style={{ border: `2px solid ${T.amber}`, background: "rgba(245,185,74,0.16)", color: "#FFE2A8", borderRadius: 6, padding: "0 4px" }}>{hl}</span>}
            </React.Fragment>
          ))}
          <span style={{ opacity: Math.floor(frame / 15) % 2 ? 0 : 1, background: "#D7DCEB" }}>&nbsp;</span>
        </pre>
      </div>
    </AbsoluteFill>
  );
};

/** Term explainer bubble, bottom left, over whatever is on screen. */
export const TermBubble: React.FC<{ beat: Beat; durationInFrames: number }> = ({ beat, durationInFrames }) => {
  const frame = useCurrentFrame();
  const p = useProgress(0, 14);
  const out = interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (!beat.term) return null;
  return (
    <div style={{ position: "absolute", left: 80, bottom: 110, width: 720, opacity: p * out, transform: `translateY(${(1 - p) * 30}px)`, padding: "24px 30px", borderRadius: 20, background: "rgba(20,22,34,0.92)", border: "1.5px solid rgba(150,110,255,0.45)", boxShadow: "0 20px 60px rgba(0,0,0,0.5)", fontFamily: T.font }}>
      <div style={{ color: "#B9A2FF", fontFamily: T.mono, fontSize: 18, letterSpacing: "0.16em" }}>TERM</div>
      <div style={{ marginTop: 8, color: T.ink, fontSize: 32, fontWeight: 700 }}>{beat.term.term}</div>
      <div style={{ marginTop: 8, color: T.soft, fontSize: 25, lineHeight: 1.45 }}>{beat.term.explanation}</div>
    </div>
  );
};

/** Chrome 3D title with a light sweep, for the channel intro. */
export const MetalTitle: React.FC<{ lines: string[]; sub?: string }> = ({ lines, sub }) => {
  const frame = useCurrentFrame();
  const p = useProgress(0, 40);
  const sweep = interpolate(frame, [10, 70], [-60, 160], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const subIn = useAppear(30, 14);
  const depth = Array.from({ length: 10 }, (_, i) => `0 ${i + 1}px 0 hsl(220 18% ${32 - i * 2.4}%)`).join(", ");
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", background: "radial-gradient(1200px 700px at 50% 45%, #1b2a44, #070a12 75%)" }}>
      <div style={{ transform: `perspective(1400px) rotateX(${(1 - p) * 18}deg) scale(${1.12 - 0.12 * p})`, opacity: p, textAlign: "center" }}>
        {lines.map((l) => (
          <div key={l} style={{ position: "relative", fontFamily: T.display, fontWeight: 800, fontSize: 170, lineHeight: 1.02, letterSpacing: "0.02em", textTransform: "uppercase" }}>
            <span style={{ position: "absolute", inset: 0, color: "transparent", textShadow: `${depth}, 0 18px 40px rgba(0,0,0,0.7)` }}>{l}</span>
            <span
              style={{
                position: "relative",
                backgroundImage: `linear-gradient(100deg, transparent ${sweep - 18}%, rgba(255,255,255,0.95) ${sweep}%, transparent ${sweep + 18}%), linear-gradient(180deg, #fdfeff 0%, #b9c6d8 38%, #5d6b80 52%, #c9d4e4 64%, #f4f7fb 100%)`,
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
                WebkitTextStroke: "2px rgba(225,235,250,0.85)",
              }}
            >
              {l}
            </span>
          </div>
        ))}
        {sub && <div style={{ ...subIn, marginTop: 40, color: "#9FB3D1", fontFamily: T.mono, fontSize: 30, letterSpacing: "0.18em" }}>{sub}</div>}
      </div>
    </AbsoluteFill>
  );
};

export const OutroScene: React.FC<{ week: string }> = ({ week }) => {
  const a = useAppear(0, 20);
  const b = useAppear(16, 20);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", textAlign: "center", fontFamily: T.display }}>
      <div style={{ ...a, color: T.ink, fontSize: 96, fontWeight: 800, letterSpacing: "-0.01em" }}>That's the week.</div>
      <div style={{ ...b, marginTop: 34, color: T.soft, fontSize: 36, lineHeight: 1.5 }}>
        Every source is linked in the description.
        <br />
        <span style={{ color: "#7DF0DF" }}>Subscribe</span> for {week === "" ? "next week" : "next week's edition"}.
      </div>
    </AbsoluteFill>
  );
};
