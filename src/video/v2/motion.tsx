import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "./theme.js";

/**
 * Motion variety: entrance styles, shot transitions and backdrops, so that
 * consecutive scenes don't all fade-and-rise the same way.
 */

export type Enter = "rise" | "pop" | "wipe" | "flip" | "slide" | "blur";

/** Style for an element entering with `kind`, `delay` frames in. */
export function useEnter(kind: Enter, delay = 0, dur = 18): React.CSSProperties {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bouncy = kind === "pop";
  const p = spring({ frame: frame - delay, fps, config: bouncy ? { damping: 11, stiffness: 160 } : { damping: 200 }, durationInFrames: bouncy ? undefined : dur });
  const q = Math.min(1, p);
  switch (kind) {
    case "pop":
      return { opacity: q, transform: `scale(${0.4 + 0.6 * p})` };
    case "wipe":
      return { clipPath: `inset(0 ${(1 - q) * 100}% 0 0)` };
    case "flip":
      return { opacity: q, transform: `perspective(1200px) rotateY(${(1 - q) * -75}deg)`, transformOrigin: "left center" };
    case "slide":
      return { opacity: q, transform: `translateX(${(1 - q) * -120}px)` };
    case "blur":
      return { opacity: q, filter: q < 0.99 ? `blur(${(1 - q) * 18}px)` : undefined, transform: `scale(${1.08 - 0.08 * q})` };
    default:
      return { opacity: q, transform: `translateY(${(1 - q) * 40}px)` };
  }
}

export type Cut = "fade" | "whip" | "zoom" | "wipe" | "push" | "cut";

/**
 * A shot that overlaps its neighbours by `overlap` frames and animates in and
 * out with the given transitions. Use inside a Sequence of the shot's length.
 */
export const Shot: React.FC<{ d: number; cutIn?: Cut; cutOut?: Cut; overlap?: number; children: React.ReactNode }> = ({ d, cutIn = "fade", cutOut = "fade", overlap = 12, children }) => {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [0, overlap], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const b = interpolate(frame, [d - overlap, d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  const style: React.CSSProperties = {};
  const tf: string[] = [];
  let opacity = 1, blur = 0;
  const apply = (cut: Cut, t: number, dir: 1 | -1) => {
    // t: 0 = fully in place, 1 = fully away. dir: -1 entering, 1 leaving.
    if (t <= 0) return;
    switch (cut) {
      case "whip":
        tf.push(`translateX(${-dir * t * 1920}px)`);
        blur = Math.max(blur, Math.sin(t * Math.PI) * 30 + t * 10);
        break;
      case "zoom":
        tf.push(`scale(${dir > 0 ? 1 + t * 1.8 : 1 - t * 0.35})`);
        opacity *= 1 - t;
        blur = Math.max(blur, t * 12);
        break;
      case "wipe":
        style.clipPath = dir > 0 ? `inset(0 0 0 ${t * 100}%)` : `inset(0 ${t * 100}% 0 0)`;
        break;
      case "push":
        tf.push(`translateY(${dir * -t * 1080}px)`);
        break;
      case "cut":
        opacity *= t >= 0.5 ? 0 : 1;
        break;
      default:
        opacity *= 1 - t;
    }
  };
  apply(cutIn, 1 - ease(a), -1);
  apply(cutOut, ease(b), 1);
  return (
    <AbsoluteFill style={{ ...style, opacity, transform: tf.join(" ") || undefined, filter: blur > 0.5 ? `blur(${blur}px)` : undefined }}>
      {children}
    </AbsoluteFill>
  );
};

export type BackdropKind = "grid" | "dots" | "waves" | "particles" | "plain";

/** Scene background: a texture plus two soft glows in the scene's accent hue. */
export const Backdrop: React.FC<{ kind?: BackdropKind; hue?: number }> = ({ kind = "grid", hue = 255 }) => {
  const frame = useCurrentFrame();
  const dx = Math.sin(frame / 240) * 80, dy = Math.cos(frame / 300) * 50;
  const a = `hsla(${hue}, 80%, 60%, 0.22)`, b = `hsla(${(hue + 50) % 360}, 75%, 55%, 0.15)`;
  return (
    <AbsoluteFill style={{ backgroundColor: T.bg }}>
      <AbsoluteFill style={{ background: `radial-gradient(1100px 760px at ${640 + dx}px ${300 + dy}px, ${a}, transparent 70%), radial-gradient(1000px 700px at ${1400 - dx}px ${820 - dy}px, ${b}, transparent 70%)` }} />
      {kind === "grid" && (
        <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)", backgroundSize: "64px 64px", backgroundPosition: `${frame * 0.3}px ${frame * 0.15}px` }} />
      )}
      {kind === "dots" && (
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.10) 1.5px, transparent 1.8px)", backgroundSize: "34px 34px", backgroundPosition: `0 ${-frame * 0.4}px` }} />
      )}
      {kind === "waves" && (
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: 0.35 }}>
          {Array.from({ length: 9 }, (_, i) => {
            const y = 560 + (i - 4) * 46;
            const ph = frame / 40 + i * 0.5;
            const d = Array.from({ length: 33 }, (_, k) => `${k === 0 ? "M" : "L"}${k * 60} ${y + Math.sin(k / 3 + ph) * (30 + i * 4)}`).join(" ");
            return <path key={i} d={d} fill="none" stroke={`hsla(${hue + i * 6}, 80%, 70%, ${0.25 + i * 0.03})`} strokeWidth={1.6} />;
          })}
        </svg>
      )}
      {kind === "particles" && (
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {Array.from({ length: 70 }, (_, i) => {
            const r = (n: number) => { const x = Math.sin((i + 1) * n * 91.7) * 43758.5; return x - Math.floor(x); };
            const x = (r(1) * 1920 + frame * (0.3 + r(2))) % 1920;
            const y = (r(3) * 1080 - frame * (0.2 + r(4) * 0.6) + 1080 * 4) % 1080;
            return <circle key={i} cx={x} cy={y} r={1 + r(5) * 2.2} fill={`hsla(${hue}, 90%, 80%, ${0.15 + r(6) * 0.4})`} />;
          })}
        </svg>
      )}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.65) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Slow camera drift for a whole shot. */
export const Drift: React.FC<{ kind?: "push" | "pan" | "tilt" | "none"; d: number; children: React.ReactNode }> = ({ kind = "push", d, children }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [0, d], [0, 1], { extrapolateRight: "clamp" });
  const tf = kind === "push" ? `scale(${1 + 0.06 * t})` : kind === "pan" ? `translateX(${(0.5 - t) * 60}px) scale(1.04)` : kind === "tilt" ? `perspective(2000px) rotateX(${(0.5 - t) * 6}deg) scale(1.03)` : undefined;
  return <AbsoluteFill style={{ transform: tf }}>{children}</AbsoluteFill>;
};
