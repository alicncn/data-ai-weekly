import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "./theme.js";
import type { Scene } from "./model.js";

/** Fade and rise in, starting at `delay` frames. */
export function useEnter(delay = 0, distance = 24) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 18 });
  return { opacity: p, transform: `translateY(${(1 - p) * distance}px)` } as React.CSSProperties;
}

export const Background: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 300) * 60;
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 600px at ${1500 + drift}px 120px, rgba(139,124,246,0.20), transparent 70%),
            radial-gradient(1000px 700px at ${200 - drift}px 1000px, rgba(79,209,197,0.14), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.07) 1.5px, transparent 1.5px)",
          backgroundSize: "40px 40px",
          maskImage: "linear-gradient(180deg, rgba(0,0,0,0.9), rgba(0,0,0,0.2))",
        }}
      />
    </AbsoluteFill>
  );
};

export const Logo: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.4 }}>
    <div style={{ position: "relative", width: size, height: size }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: size * 0.62, height: size * 0.62, borderRadius: size * 0.14, background: theme.accent }} />
      <div style={{ position: "absolute", right: 0, bottom: 0, width: size * 0.62, height: size * 0.62, borderRadius: size * 0.14, background: theme.accent2, mixBlendMode: "screen" }} />
    </div>
    <div style={{ fontFamily: theme.font, fontWeight: 800, letterSpacing: "0.08em", fontSize: size * 0.62, color: theme.text }}>
      DATA &amp; AI WEEKLY
    </div>
  </div>
);

export const Chip: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = theme.accent }) => (
  <div
    style={{
      display: "inline-flex", alignItems: "center", gap: 12, padding: "10px 20px", borderRadius: 999,
      border: `1.5px solid ${color}55`, background: `${color}14`, color,
      fontFamily: theme.mono, fontSize: 24, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase",
    }}
  >
    <div style={{ width: 10, height: 10, borderRadius: 5, background: color }} />
    {children}
  </div>
);

/** Brand bar; hidden on the intro and outro, which show the logo large. */
export const TopBar: React.FC<{ week: string; hideBefore: number; hideFrom: number }> = ({ week, hideBefore, hideFrom }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [hideBefore - 10, hideBefore, hideFrom - 10, hideFrom], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
  <div style={{ opacity, position: "absolute", top: 56, left: theme.padX, right: theme.padX, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
    <Logo />
    <div style={{ fontFamily: theme.mono, fontSize: 24, color: theme.muted, letterSpacing: "0.1em" }}>{week}</div>
  </div>
  );
};

/** Chapter bar along the bottom: one block per scene, filled as the video plays. */
export const ProgressBar: React.FC<{ scenes: Scene[]; total: number }> = ({ scenes, total }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: theme.padX, right: theme.padX, bottom: 56, display: "flex", gap: 6, height: 8 }}>
      {scenes.map((s) => {
        const fill = interpolate(frame, [s.from, s.from + s.durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const active = frame >= s.from && frame < s.from + s.durationInFrames;
        return (
          <div key={s.index} style={{ flexGrow: s.durationInFrames / total, flexBasis: 0, height: active ? 8 : 6, alignSelf: "center", borderRadius: 4, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div style={{ width: `${fill * 100}%`, height: "100%", background: active ? theme.accent : "rgba(79,209,197,0.55)" }} />
          </div>
        );
      })}
    </div>
  );
};
