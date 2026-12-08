import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { LogoData } from "../timeline.js";
import { AMBIENT, T, type ToneName } from "./theme.js";

/** 0 → 1 spring starting at `delay` frames. */
export function useProgress(delay = 0, durationInFrames = 18): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames });
}

/** Fade + rise + un-blur in. */
export function useAppear(delay = 0, distance = 24): React.CSSProperties {
  const p = useProgress(delay);
  return { opacity: p, transform: `translateY(${(1 - p) * distance}px) scale(${0.97 + 0.03 * p})`, filter: p < 0.99 ? `blur(${(1 - p) * 8}px)` : undefined };
}

/** Linear 0 → 1 between two frames. */
export function useRamp(from: number, to: number): number {
  const frame = useCurrentFrame();
  return interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

export const Ambient: React.FC<{ mood?: ToneName }> = ({ mood = "neutral" }) => {
  const frame = useCurrentFrame();
  const [a, b] = AMBIENT[mood];
  const dx = Math.sin(frame / 240) * 80;
  const dy = Math.cos(frame / 300) * 50;
  return (
    <AbsoluteFill style={{ backgroundColor: T.bg }}>
      <AbsoluteFill style={{ background: `radial-gradient(1100px 760px at ${640 + dx}px ${300 + dy}px, ${a}, transparent 70%), radial-gradient(1000px 700px at ${1400 - dx}px ${820 - dy}px, ${b}, transparent 70%)` }} />
      <AbsoluteFill
        style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
          backgroundSize: "6px 6px",
          opacity: 0.55,
        }}
      />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.65) 100%)" }} />
    </AbsoluteFill>
  );
};

/** White logo or icon on a purple rounded badge. */
export const Badge: React.FC<{ logo?: LogoData; icon?: string; size?: number }> = ({ logo, icon, size = 52 }) => {
  const inner = size * 0.56;
  let content: React.ReactNode = null;
  if (logo?.kind === "path") {
    content = <svg viewBox={logo.viewBox} width={inner} height={inner}><path d={logo.path} fill="#fff" /></svg>;
  } else if (logo?.kind === "svg") {
    content = <div style={{ width: inner, height: inner, filter: "brightness(0) invert(1)", display: "flex" }} dangerouslySetInnerHTML={{ __html: logo.svg.replace("<svg", '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid meet"') }} />;
  } else if (icon) {
    content = <svg viewBox="0 0 24 24" width={inner} height={inner} fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: icon }} />;
  } else if (logo?.kind === "monogram") {
    content = <div style={{ fontFamily: T.display, fontWeight: 700, color: "#fff", fontSize: size * (logo.text.length > 2 ? 0.3 : 0.38), letterSpacing: "0.02em" }}>{logo.text}</div>;
  }
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.24, background: T.badge, border: `1.5px solid ${T.badgeBorder}`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px rgba(60,20,160,0.45), inset 0 1px 0 rgba(255,255,255,0.18)", flexShrink: 0 }}>
      {content}
    </div>
  );
};

export const Port: React.FC<{ x: number; y: number; on?: boolean }> = ({ x, y, on = true }) => (
  <div style={{ position: "absolute", left: x - 9, top: y - 9, width: 18, height: 18, borderRadius: 9, background: on ? T.port : "#3a3550", border: "2.5px solid rgba(255,255,255,0.85)", boxShadow: on ? "0 0 10px rgba(122,77,240,0.8)" : undefined }} />
);

/**
 * Text with one phrase marked by a sweeping highlighter. Case-insensitive;
 * if the phrase is not found the text is shown plain.
 */
export const Highlighted: React.FC<{ text: string; phrase?: string; at: number; color?: string; ink?: string; duration?: number }> = ({ text, phrase, at, color = T.marker, ink = "#111", duration = 14 }) => {
  const p = useRamp(at, at + duration);
  const i = phrase ? text.toLowerCase().indexOf(phrase.toLowerCase()) : -1;
  if (!phrase || i < 0) return <>{text}</>;
  const mark = text.slice(i, i + phrase.length);
  return (
    <>
      {text.slice(0, i)}
      <span
        style={{
          backgroundImage: `linear-gradient(${color}, ${color})`,
          backgroundRepeat: "no-repeat",
          backgroundSize: `${p * 100}% 100%`,
          color: p > 0.4 ? ink : undefined,
          padding: "0 6px",
          margin: "0 -6px",
          borderRadius: 4,
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {mark}
      </span>
      {text.slice(i + phrase.length)}
    </>
  );
};

/** A desktop browser window frame with tabs and an address bar. */
export const BrowserWindow: React.FC<{ url: string; tab: string; tabIcon?: React.ReactNode; width: number; height: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ url, tab, tabIcon, width, height, children, style }) => (
  <div style={{ width, height, borderRadius: 22, background: "#202331", border: "2px solid #3a3e50", boxShadow: "0 40px 120px rgba(0,0,0,0.6)", overflow: "hidden", display: "flex", flexDirection: "column", ...style }}>
    <div style={{ height: 60, display: "flex", alignItems: "flex-end", padding: "0 18px", gap: 10, background: "#16181f" }}>
      <div style={{ display: "flex", gap: 9, alignSelf: "center", marginRight: 14 }}>
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c }} />)}
      </div>
      <div style={{ height: 44, width: 340, borderRadius: "12px 12px 0 0", background: "#262a37", display: "flex", alignItems: "center", gap: 10, padding: "0 16px", color: T.soft, fontFamily: T.font, fontSize: 18, overflow: "hidden", whiteSpace: "nowrap" }}>
        {tabIcon}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{tab}</span>
      </div>
    </div>
    <div style={{ height: 58, background: "#262a37", display: "flex", alignItems: "center", gap: 18, padding: "0 22px", color: T.muted, fontFamily: T.font, fontSize: 20 }}>
      <span>‹</span><span>›</span><span>↻</span>
      <div style={{ flex: 1, height: 38, borderRadius: 19, background: "#16181f", display: "flex", alignItems: "center", padding: "0 18px", gap: 10, color: T.soft, overflow: "hidden", whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 15 }}>🔒</span>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{url}</span>
      </div>
    </div>
    <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>{children}</div>
  </div>
);

/** Small chip in the top-left: section label and chapter title. */
export const ChapterChip: React.FC<{ label: string; heading: string }> = ({ label, heading }) => {
  const s = useAppear(4, 10);
  return (
    <div style={{ ...s, position: "absolute", left: 80, top: 56, display: "flex", alignItems: "center", gap: 16, fontFamily: T.font }}>
      <div style={{ padding: "8px 16px", borderRadius: 999, background: "rgba(122,77,240,0.18)", border: "1.5px solid rgba(150,110,255,0.45)", color: "#CDBBFF", fontFamily: T.mono, fontSize: 20, letterSpacing: "0.12em", textTransform: "uppercase" }}>{label}</div>
      <div style={{ color: T.muted, fontSize: 24, maxWidth: 1100, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{heading}</div>
    </div>
  );
};
