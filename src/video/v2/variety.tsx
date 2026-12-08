import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { LogoData } from "../timeline.js";
import { useEnter } from "./motion.js";
import { Badge, Highlighted } from "./primitives.js";
import { T } from "./theme.js";

/**
 * More scene kinds for variety: kinetic type, before/after, data flow, bar
 * race, timeline, model card, layer stack, phone post and logo clash. Each
 * takes plain data, so the script (or a hand-made reel) can drive it.
 */

type Logos = Record<string, LogoData>;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function useSpring(delay: number, cfg: { damping?: number; stiffness?: number } = { damping: 200 }, dur?: number) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: cfg, ...(dur ? { durationInFrames: dur } : {}) });
}

/** Entity chip: badge with logo plus name. */
const Chip: React.FC<{ name: string; logos: Logos; size?: number; glow?: string; style?: React.CSSProperties }> = ({ name, logos, size = 30, glow = T.tones.neutral.glow, style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "12px 24px 12px 12px", borderRadius: 20, background: "rgba(22,25,37,0.92)", border: "1.5px solid rgba(255,255,255,0.14)", boxShadow: `0 0 36px ${glow}`, color: T.ink, fontFamily: T.font, fontWeight: 650, fontSize: size, whiteSpace: "nowrap", ...style }}>
    <Badge logo={logos[name]} size={size * 1.8} />
    {logos[name]?.title ?? name}
  </div>
);

// ---------------------------------------------------------------- kinetic type

/** Big words slamming in one after another; `accent` words get colour. */
export const KineticText: React.FC<{ lines: { text: string; accent?: boolean; small?: boolean }[]; gap?: number }> = ({ lines, gap = 14 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 10 }}>
      {lines.map((l, i) => {
        const p = spring({ frame: frame - i * gap, fps, config: { damping: 12, stiffness: 180 } });
        const shake = i * gap <= frame && frame < i * gap + 6 ? Math.sin(frame * 3) * 4 : 0;
        return (
          <div
            key={i}
            style={{
              fontFamily: T.display, fontWeight: 800, fontSize: l.small ? 54 : 150, lineHeight: 1, letterSpacing: "-0.02em", textTransform: "uppercase",
              color: l.accent ? "transparent" : T.ink,
              backgroundImage: l.accent ? "linear-gradient(90deg, #8B6CFF, #3FD3C1)" : undefined,
              WebkitBackgroundClip: l.accent ? "text" : undefined, backgroundClip: l.accent ? "text" : undefined,
              opacity: Math.min(1, p * 1.5), transform: `translateX(${shake}px) scale(${2.2 - 1.2 * p})`, filter: p < 0.6 ? `blur(${(0.6 - p) * 20}px)` : undefined,
            }}
          >
            {l.text}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- before / after

export const BeforeAfter: React.FC<{ before: { title: string; steps: string[] }; after: { title: string; steps: string[] }; logos: Logos; entity?: string }> = ({ before, after }) => {
  const split = useSpring(4, { damping: 200 }, 24);
  const strike = useSpring(40, { damping: 200 }, 18);
  const right = useSpring(52, { damping: 14, stiffness: 120 });
  const Col: React.FC<{ side: "l" | "r"; data: { title: string; steps: string[] } }> = ({ side, data }) => (
    <div style={{ width: 720, fontFamily: T.font }}>
      <div style={{ fontFamily: T.mono, fontSize: 24, letterSpacing: "0.2em", color: side === "l" ? "#FF9F95" : "#7DF0DF" }}>{side === "l" ? "BEFORE" : "NOW"}</div>
      <div style={{ marginTop: 12, fontSize: 52, fontWeight: 750, color: T.ink }}>{data.title}</div>
      <div style={{ marginTop: 40, display: "flex", flexDirection: "column", gap: 18 }}>
        {data.steps.map((s, i) => (
          <StepRow key={i} text={s} i={i} side={side} strike={side === "l" ? strike : 0} start={side === "l" ? 10 : 58} />
        ))}
      </div>
    </div>
  );
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", gap: 120, alignItems: "flex-start" }}>
        <div style={{ opacity: 1 - strike * 0.45, filter: strike > 0.1 ? "grayscale(0.7)" : undefined }}><Col side="l" data={before} /></div>
        <div style={{ width: 4, height: 620 * split, borderRadius: 2, background: "linear-gradient(180deg, transparent, rgba(255,255,255,0.5), transparent)", alignSelf: "center" }} />
        <div style={{ opacity: right, transform: `translateX(${(1 - right) * 80}px)` }}><Col side="r" data={after} /></div>
      </div>
    </AbsoluteFill>
  );
};

const StepRow: React.FC<{ text: string; i: number; side: "l" | "r"; strike: number; start: number }> = ({ text, i, side, strike, start }) => {
  const e = useEnter(side === "l" ? "slide" : "pop", start + i * 8);
  const c = side === "l" ? "rgba(255,107,107,0.6)" : "rgba(63,211,193,0.7)";
  return (
    <div style={{ ...e, position: "relative", display: "flex", alignItems: "center", gap: 18, padding: "18px 24px", borderRadius: 16, background: "rgba(22,25,37,0.9)", border: `1.5px solid ${c}`, color: T.ink, fontSize: 32 }}>
      <div style={{ width: 14, height: 14, borderRadius: 7, background: c }} />
      {text}
      {side === "l" && <div style={{ position: "absolute", left: 16, top: "50%", height: 4, width: `${strike * 92}%`, background: "#FF6B6B", borderRadius: 2 }} />}
    </div>
  );
};

// ---------------------------------------------------------------- data flow

/** Logos in a row with particles streaming between them. */
export const DataFlow: React.FC<{ nodes: { name: string; note?: string }[]; logos: Logos; label?: string }> = ({ nodes, logos, label }) => {
  const frame = useCurrentFrame();
  const n = nodes.length;
  const xs = nodes.map((_, i) => 260 + (i * (1920 - 520)) / Math.max(1, n - 1));
  const y = 540;
  return (
    <AbsoluteFill>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <linearGradient id="flow" x1="0" x2="1"><stop offset="0" stopColor="#8B6CFF" /><stop offset="1" stopColor="#3FD3C1" /></linearGradient>
        </defs>
        {xs.slice(0, -1).map((x, i) => {
          const on = interpolate(frame, [20 + i * 14, 40 + i * 14], [0, 1], clamp);
          const x2 = xs[i + 1]!;
          return (
            <g key={i}>
              <line x1={x + 130} y1={y} x2={x + 130 + (x2 - x - 260) * on} y2={y} stroke="url(#flow)" strokeWidth={6} strokeLinecap="round" opacity={0.35} />
              {on >= 1 && Array.from({ length: 7 }, (_, k) => {
                const t = ((frame * 0.018 + k / 7 + i * 0.13) % 1);
                return <circle key={k} cx={x + 130 + (x2 - x - 260) * t} cy={y + Math.sin(t * Math.PI * 2 + k) * 8} r={7} fill="#B9F7EE" opacity={Math.sin(t * Math.PI)} style={{ filter: "drop-shadow(0 0 8px #3FD3C1)" }} />;
              })}
            </g>
          );
        })}
      </svg>
      {nodes.map((nd, i) => (
        <FlowNode key={i} x={xs[i]!} y={y} name={nd.name} note={nd.note} logos={logos} delay={6 + i * 14} />
      ))}
      {label && <div style={{ position: "absolute", left: 0, right: 0, top: 760, textAlign: "center", color: T.soft, fontFamily: T.display, fontSize: 38, opacity: interpolate(frame, [60, 80], [0, 1], clamp) }}>{label}</div>}
    </AbsoluteFill>
  );
};

const FlowNode: React.FC<{ x: number; y: number; name: string; note?: string; logos: Logos; delay: number }> = ({ x, y, name, note, logos, delay }) => {
  const e = useEnter("pop", delay);
  return (
    <div style={{ ...e, position: "absolute", left: x - 130, top: y - 130, width: 260, height: 260, borderRadius: 40, background: "linear-gradient(160deg, rgba(60,45,140,0.9), rgba(22,25,37,0.95))", border: "2px solid rgba(190,160,255,0.45)", boxShadow: "0 0 60px rgba(110,80,240,0.45)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 }}>
      <Badge logo={logos[name]} size={96} />
      <div style={{ color: T.ink, fontFamily: T.font, fontWeight: 650, fontSize: 28, textAlign: "center", padding: "0 10px" }}>{logos[name]?.title ?? name}</div>
      {note && <div style={{ position: "absolute", bottom: -54, color: T.muted, fontFamily: T.mono, fontSize: 22 }}>{note}</div>}
    </div>
  );
};

// ---------------------------------------------------------------- bar race / leaderboard

export const BarRace: React.FC<{ title: string; unit?: string; rows: { label: string; value: number; entity?: string; highlight?: boolean }[]; logos: Logos }> = ({ title, unit = "", rows, logos }) => {
  const frame = useCurrentFrame();
  const max = Math.max(...rows.map((r) => r.value));
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const head = useEnter("wipe", 0, 20);
  return (
    <AbsoluteFill style={{ padding: "0 220px", justifyContent: "center", fontFamily: T.font }}>
      <div style={{ ...head, color: T.ink, fontFamily: T.display, fontWeight: 700, fontSize: 56 }}>{title}</div>
      <div style={{ marginTop: 60, display: "flex", flexDirection: "column", gap: 30 }}>
        {sorted.map((r, i) => {
          const p = interpolate(frame, [14 + i * 6, 60 + i * 6], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
          const hl = r.highlight && frame > 70;
          return (
            <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <div style={{ width: 60, color: T.muted, fontFamily: T.mono, fontSize: 32 }}>#{i + 1}</div>
              <div style={{ width: 1100, height: 92, borderRadius: 18, background: "rgba(255,255,255,0.05)", position: "relative", overflow: "hidden", border: hl ? "2px solid #FFE14D" : "2px solid transparent", boxShadow: hl ? "0 0 40px rgba(255,225,77,0.35)" : undefined }}>
                <div style={{ position: "absolute", inset: 0, width: `${(r.value / max) * 100 * p}%`, background: r.highlight ? "linear-gradient(90deg, #6A3DE8, #8B6CFF)" : "linear-gradient(90deg, #2c3350, #48507a)", borderRadius: 18 }} />
                <div style={{ position: "absolute", left: 16, top: 0, bottom: 0, display: "flex", alignItems: "center", gap: 18, color: "#fff", fontSize: 34, fontWeight: 650 }}>
                  {r.entity && <Badge logo={logos[r.entity]} size={60} />}
                  {r.label}
                </div>
              </div>
              <div style={{ width: 200, color: r.highlight ? "#FFE14D" : T.soft, fontFamily: T.display, fontWeight: 700, fontSize: 44 }}>{(r.value * p).toFixed(1)}{unit}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- timeline

export const TimelineScene: React.FC<{ title: string; events: { date: string; label: string; entity?: string }[]; logos: Logos }> = ({ title, events, logos }) => {
  const frame = useCurrentFrame();
  const n = events.length;
  const line = interpolate(frame, [6, 20 + n * 16], [0, 1], clamp);
  const x0 = 180, x1 = 1740;
  const head = useEnter("blur", 0);
  return (
    <AbsoluteFill style={{ fontFamily: T.font }}>
      <div style={{ ...head, position: "absolute", left: 0, right: 0, top: 170, textAlign: "center", color: T.ink, fontFamily: T.display, fontSize: 58, fontWeight: 700 }}>{title}</div>
      <div style={{ position: "absolute", left: x0, top: 560, width: (x1 - x0) * line, height: 4, background: "linear-gradient(90deg, #8B6CFF, #3FD3C1)", boxShadow: "0 0 20px rgba(139,108,255,0.7)" }} />
      {events.map((e, i) => {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
        const on = line * (x1 - x0) + x0 >= x;
        const p = interpolate(frame, [6 + ((x - x0) / (x1 - x0)) * (14 + n * 16), 18 + ((x - x0) / (x1 - x0)) * (14 + n * 16)], [0, 1], clamp);
        const up = i % 2 === 0;
        return (
          <div key={i} style={{ position: "absolute", left: x - 150, top: up ? 300 : 600, width: 300, height: 240, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: up ? "flex-end" : "flex-start", gap: 14, opacity: p, transform: `translateY(${(1 - p) * (up ? 30 : -30)}px)` }}>
            {!up && <div style={{ width: 2, height: 30, background: "rgba(255,255,255,0.3)" }} />}
            {e.entity && <Badge logo={logos[e.entity]} size={64} />}
            <div style={{ color: T.ink, fontSize: 28, fontWeight: 650, textAlign: "center" }}>{e.label}</div>
            <div style={{ color: "#B9A2FF", fontFamily: T.mono, fontSize: 22 }}>{e.date}</div>
            {up && <div style={{ width: 2, height: 30, background: "rgba(255,255,255,0.3)" }} />}
            <div style={{ position: "absolute", left: 140, top: up ? 252 : -48, width: 20, height: 20, borderRadius: 10, background: on ? "#3FD3C1" : "#333", boxShadow: on ? "0 0 18px #3FD3C1" : undefined }} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- model card

export const ModelCard: React.FC<{ name: string; entity?: string; rows: { k: string; v: string }[]; tag?: string; logos: Logos }> = ({ name, entity, rows, tag, logos }) => {
  const frame = useCurrentFrame();
  const card = useEnter("flip", 0, 22);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      <div style={{ ...card, width: 1100, borderRadius: 28, overflow: "hidden", background: "rgba(18,20,31,0.96)", border: "1.5px solid rgba(190,160,255,0.4)", boxShadow: "0 0 80px rgba(110,80,240,0.35), 0 40px 100px rgba(0,0,0,0.6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, padding: "34px 44px", background: "linear-gradient(100deg, #3E1D9E, #6A3DE8 60%, #3D49D6)" }}>
          {entity && <Badge logo={logos[entity]} size={84} />}
          <div style={{ color: "#fff", fontSize: 54, fontWeight: 750, letterSpacing: "-0.01em" }}>{name}</div>
          {tag && <div style={{ marginLeft: "auto", padding: "8px 18px", borderRadius: 999, background: "rgba(255,255,255,0.18)", color: "#fff", fontFamily: T.mono, fontSize: 22 }}>{tag}</div>}
        </div>
        <div style={{ padding: "18px 44px 30px" }}>
          {rows.map((r, i) => {
            const start = 22 + i * 13;
            const chars = Math.floor(interpolate(frame, [start, start + 14], [0, r.v.length], clamp));
            const show = frame >= start - 4;
            return (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 0", borderBottom: i < rows.length - 1 ? "1px solid rgba(255,255,255,0.08)" : undefined, opacity: show ? 1 : 0.25 }}>
                <div style={{ color: T.muted, fontSize: 30 }}>{r.k}</div>
                <div style={{ color: T.ink, fontFamily: T.mono, fontSize: 34, fontWeight: 600 }}>
                  {r.v.slice(0, chars)}
                  {chars < r.v.length && show && <span style={{ opacity: frame % 10 < 5 ? 1 : 0 }}>▍</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- layer stack

export const LayerStack: React.FC<{ layers: { label: string; entity?: string }[]; focus: number; logos: Logos; title?: string }> = ({ layers, focus, logos, title }) => {
  const frame = useCurrentFrame();
  const pop = interpolate(frame, [60, 80], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  const spin = interpolate(frame, [0, 200], [-8, 6]);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      {title && <div style={{ position: "absolute", top: 110, color: T.ink, fontFamily: T.display, fontSize: 54, fontWeight: 700 }}>{title}</div>}
      <div style={{ position: "relative", width: 900, height: 600, transform: `perspective(2200px) rotateX(58deg) rotateZ(${-30 + spin}deg)`, transformStyle: "preserve-3d", marginTop: 120 }}>
        {layers.map((l, i) => {
          const p = interpolate(frame, [i * 10, i * 10 + 22], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
          const isF = i === focus;
          const z = i * 110 + (1 - p) * 400 + (isF ? pop * 120 : 0);
          return (
            <div key={i} style={{ position: "absolute", inset: 0, transform: `translateZ(${z}px) ${isF ? `translateX(${pop * 160}px)` : ""}`, opacity: p * (focus >= 0 && !isF && pop > 0 ? 1 - pop * 0.3 : 1), borderRadius: 40, background: isF ? "linear-gradient(135deg, rgba(106,61,232,0.92), rgba(63,211,193,0.75))" : "linear-gradient(135deg, rgba(40,46,74,0.92), rgba(26,30,48,0.92))", border: `2px solid ${isF ? "rgba(220,200,255,0.8)" : "rgba(255,255,255,0.18)"}`, boxShadow: isF ? "0 0 90px rgba(139,108,255,0.6)" : "0 20px 50px rgba(0,0,0,0.5)", display: "flex", alignItems: "center", padding: "0 60px", gap: 30 }}>
              {l.entity && <Badge logo={logos[l.entity]} size={110} />}
              <div style={{ color: "#fff", fontSize: 72, fontWeight: 750 }}>{l.label}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- phone post

export const PhonePost: React.FC<{ author: string; handle: string; entity?: string; text: string; highlight?: string; stats?: string; logos: Logos; side?: React.ReactNode }> = ({ author, handle, entity, text, highlight, stats, logos, side }) => {
  const frame = useCurrentFrame();
  const phone = useEnter("rise", 0, 24);
  const tilt = interpolate(frame, [0, 180], [-6, 4]);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 140, fontFamily: T.font }}>
      <div style={{ ...phone, transform: `${phone.transform} perspective(1600px) rotateY(${tilt}deg)` }}>
        <div style={{ width: 470, height: 940, borderRadius: 64, background: "#05060a", border: "3px solid #3a3e50", padding: 16, boxShadow: "0 50px 120px rgba(0,0,0,0.7), 0 0 60px rgba(110,80,240,0.25)" }}>
          <div style={{ width: "100%", height: "100%", borderRadius: 50, background: "#0f1118", overflow: "hidden", position: "relative" }}>
            <div style={{ position: "absolute", top: 14, left: "50%", marginLeft: -60, width: 120, height: 32, borderRadius: 16, background: "#000" }} />
            <div style={{ padding: "84px 30px 0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <Badge logo={entity ? logos[entity] : undefined} size={66} />
                <div>
                  <div style={{ color: T.ink, fontSize: 26, fontWeight: 700 }}>{author}</div>
                  <div style={{ color: T.muted, fontSize: 21 }}>{handle}</div>
                </div>
              </div>
              <div style={{ marginTop: 26, color: T.ink, fontSize: 29, lineHeight: 1.42 }}>
                <Highlighted text={text} phrase={highlight} at={34} color={T.markerBlue} ink="#fff" duration={18} />
              </div>
              {stats && <div style={{ marginTop: 26, paddingTop: 18, borderTop: "1px solid rgba(255,255,255,0.1)", color: T.muted, fontSize: 21 }}>{stats}</div>}
            </div>
          </div>
        </div>
      </div>
      {side}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- logo clash

export const LogoClash: React.FC<{ left: string; right: string; mode?: "vs" | "join"; caption?: string; logos: Logos }> = ({ left, right, mode = "join", caption, logos }) => {
  const frame = useCurrentFrame();
  const p = useSpring(0, { damping: 13, stiffness: 140 });
  const hit = frame >= 14 && frame < 24 ? 1 - (frame - 14) / 10 : 0;
  const gap = mode === "join" ? 230 : 330;
  const cap = useEnter("rise", 30);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      <AbsoluteFill style={{ background: `radial-gradient(600px 600px at 50% 50%, rgba(255,255,255,${hit * 0.35}), transparent 70%)` }} />
      <div style={{ position: "absolute", left: 960 - gap - 150 - (1 - p) * 900, top: 390, transform: `rotate(${(1 - p) * -30}deg)` }}><BigBadge name={left} logos={logos} /></div>
      <div style={{ position: "absolute", left: 960 + gap - 150 + (1 - p) * 900, top: 390, transform: `rotate(${(1 - p) * 30}deg)` }}><BigBadge name={right} logos={logos} /></div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 470, textAlign: "center", color: mode === "vs" ? "#FF8A80" : "#7DF0DF", fontFamily: T.display, fontWeight: 800, fontSize: mode === "vs" ? 110 : 120, opacity: interpolate(frame, [14, 22], [0, 1], clamp), transform: `scale(${1 + hit * 0.6})` }}>{mode === "vs" ? "VS" : "+"}</div>
      {caption && <div style={{ ...cap, position: "absolute", left: 0, right: 0, top: 790, textAlign: "center", color: T.ink, fontFamily: T.display, fontSize: 50, fontWeight: 650 }}>{caption}</div>}
    </AbsoluteFill>
  );
};

const BigBadge: React.FC<{ name: string; logos: Logos }> = ({ name, logos }) => (
  <div style={{ width: 300, display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
    <div style={{ filter: "drop-shadow(0 0 50px rgba(110,80,240,0.7))" }}><Badge logo={logos[name]} size={220} /></div>
    <div style={{ color: T.ink, fontSize: 38, fontWeight: 700, whiteSpace: "nowrap" }}>{logos[name]?.title ?? name}</div>
  </div>
);

export { Chip };
