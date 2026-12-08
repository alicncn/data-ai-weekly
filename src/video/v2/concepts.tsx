import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { LogoData } from "../timeline.js";
import { useEnter } from "./motion.js";
import { Badge } from "./primitives.js";
import { T } from "./theme.js";

/**
 * Concept animations: small, reusable explainers with a few parameters.
 * The script picks one and fills in the numbers; nothing here is free-form.
 */

type Logos = Record<string, LogoData>;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = (x: number) => 1 - Math.pow(1 - x, 3);

const Caption: React.FC<{ text: string; at: number }> = ({ text, at }) => {
  const e = useEnter("rise", at);
  return <div style={{ ...e, position: "absolute", left: 0, right: 0, bottom: 120, textAlign: "center", color: T.ink, fontFamily: T.display, fontSize: 46, fontWeight: 650 }}>{text}</div>;
};

// ---------------------------------------------------------------- mixture of experts

/** Tokens go through a router; only `active` of `experts` light up for each. */
export const MoERouting: React.FC<{ experts?: number; active?: number; caption?: string; total?: string; activeLabel?: string }> = ({ experts = 8, active = 2, caption, total, activeLabel }) => {
  const frame = useCurrentFrame();
  const cycle = 46;
  const tok = Math.floor(Math.max(0, frame - 20) / cycle);
  const t = (Math.max(0, frame - 20) % cycle) / cycle;
  const pick = (k: number) => Array.from({ length: active }, (_, j) => (k * 3 + j * 5 + 1) % experts);
  const chosen = frame >= 20 ? pick(tok) : [];
  const ex = Array.from({ length: experts }, (_, i) => ({ x: 1180, y: 120 + (i * 680) / (experts - 1) }));
  const router = { x: 700, y: 460 };
  const tokenX = interpolate(t, [0, 0.4], [200, router.x], clamp);
  const toExpert = interpolate(t, [0.45, 0.85], [0, 1], clamp);
  const routerIn = useEnter("pop", 2);
  return (
    <AbsoluteFill style={{ fontFamily: T.font }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {ex.map((e, i) => {
          const on = chosen.includes(i);
          return <path key={i} d={`M${router.x + 90} ${router.y} C ${router.x + 260} ${router.y}, ${e.x - 220} ${e.y}, ${e.x - 10} ${e.y}`} fill="none" stroke={on ? "#3FD3C1" : "rgba(255,255,255,0.12)"} strokeWidth={on ? 4 : 2} strokeDasharray="10 8" strokeDashoffset={-frame * 2} />;
        })}
        {frame >= 20 && t < 0.45 && <circle cx={tokenX} cy={router.y} r={20} fill="#FFE14D" style={{ filter: "drop-shadow(0 0 12px #FFE14D)" }} />}
        {frame >= 20 && t >= 0.45 && chosen.map((c) => {
          const e = ex[c]!;
          const u = ease(toExpert);
          const x = (1 - u) ** 3 * (router.x + 90) + 3 * (1 - u) ** 2 * u * (router.x + 260) + 3 * (1 - u) * u * u * (e.x - 220) + u ** 3 * (e.x - 10);
          const y = (1 - u) ** 3 * router.y + 3 * (1 - u) ** 2 * u * router.y + 3 * (1 - u) * u * u * e.y + u ** 3 * e.y;
          return <circle key={c} cx={x} cy={y} r={15} fill="#FFE14D" opacity={1 - Math.max(0, toExpert - 0.9) * 10} style={{ filter: "drop-shadow(0 0 10px #FFE14D)" }} />;
        })}
      </svg>
      <div style={{ position: "absolute", left: 120, top: router.y - 40, color: T.muted, fontFamily: T.mono, fontSize: 26 }}>token</div>
      <div style={{ ...routerIn, position: "absolute", left: router.x - 90, top: router.y - 90, width: 180, height: 180, borderRadius: 90, background: "radial-gradient(circle, #6A3DE8, #2a1670)", border: "2px solid rgba(220,200,255,0.6)", boxShadow: "0 0 60px rgba(110,80,240,0.6)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 30, fontWeight: 700 }}>router</div>
      {ex.map((e, i) => {
        const on = chosen.includes(i) && toExpert > 0.8;
        const p = interpolate(frame, [4 + i * 2, 16 + i * 2], [0, 1], clamp);
        return (
          <div key={i} style={{ position: "absolute", left: e.x, top: e.y - 36, width: 300, height: 72, borderRadius: 16, opacity: p, background: on ? "linear-gradient(100deg, #178A82, #3FD3C1)" : "rgba(30,34,52,0.9)", border: `1.5px solid ${on ? "#B9F7EE" : "rgba(255,255,255,0.14)"}`, boxShadow: on ? "0 0 40px rgba(63,211,193,0.6)" : undefined, display: "flex", alignItems: "center", padding: "0 24px", color: on ? "#fff" : T.muted, fontSize: 28, fontWeight: 600 }}>
            expert {i + 1}
          </div>
        );
      })}
      {(total || activeLabel) && (
        <div style={{ position: "absolute", right: 110, top: 440, width: 300, display: "flex", flexDirection: "column", gap: 24, opacity: interpolate(frame, [50, 66], [0, 1], clamp) }}>
          {total && <div><div style={{ color: T.muted, fontSize: 24 }}>total</div><div style={{ color: T.soft, fontFamily: T.display, fontSize: 64, fontWeight: 700 }}>{total}</div></div>}
          {activeLabel && <div><div style={{ color: T.muted, fontSize: 24 }}>active per token</div><div style={{ color: "#7DF0DF", fontFamily: T.display, fontSize: 64, fontWeight: 700 }}>{activeLabel}</div></div>}
        </div>
      )}
      {caption && <Caption text={caption} at={70} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- quantization

/** A block of weights shrinking through number formats. */
export const Quantization: React.FC<{ steps?: { label: string; bits: number }[]; caption?: string }> = ({ steps = [{ label: "BF16", bits: 16 }, { label: "FP8", bits: 8 }, { label: "4-bit", bits: 4 }], caption }) => {
  const frame = useCurrentFrame();
  const per = 40;
  const k = Math.min(steps.length - 1, Math.floor(Math.max(0, frame - 10) / per));
  const t = ease(interpolate((Math.max(0, frame - 10) % per) / per, [0, 0.5], [0, 1], clamp));
  const prev = steps[Math.max(0, k - 1)]!, cur = steps[k]!;
  const bits = k === 0 ? cur.bits : prev.bits + (cur.bits - prev.bits) * t;
  const size = 0.45 + 0.55 * (bits / steps[0]!.bits);
  const cells = 12;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      <div style={{ display: "flex", alignItems: "center", gap: 120 }}>
        <div style={{ width: 640, height: 640, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cells}, 1fr)`, gap: 6 * size, width: 640 * size, height: 640 * size }}>
            {Array.from({ length: cells * cells }, (_, i) => {
              const v = Math.sin(i * 12.9898) * 0.5 + 0.5;
              const q = Math.round(v * Math.pow(2, Math.min(bits, 6))) / Math.pow(2, Math.min(bits, 6));
              return <div key={i} style={{ borderRadius: 4 * size, background: `hsl(${250 - q * 80}, 75%, ${30 + q * 35}%)` }} />;
            })}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          {steps.map((s, i) => (
            <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 24, opacity: i <= k ? 1 : 0.3 }}>
              <div style={{ width: 250, padding: "12px 0", textAlign: "center", whiteSpace: "nowrap", borderRadius: 14, fontFamily: T.mono, fontSize: 34, fontWeight: 700, color: i === k ? "#0A0D16" : T.ink, background: i === k ? "#FFE14D" : "rgba(255,255,255,0.08)" }}>{s.label}</div>
              <div style={{ width: 340 * (s.bits / steps[0]!.bits), height: 22, borderRadius: 11, background: "linear-gradient(90deg, #6A3DE8, #3FD3C1)" }} />
              <div style={{ color: T.muted, fontSize: 26 }}>{s.bits} bits</div>
            </div>
          ))}
        </div>
      </div>
      {caption && <Caption text={caption} at={10 + per * steps.length - 20} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- batching noise

/** One prompt, run several times in different batches: outputs drift. */
export const BatchingNoise: React.FC<{ runs?: number; same?: number; caption?: string; stat?: string }> = ({ runs = 6, same = 2, caption, stat }) => {
  const frame = useCurrentFrame();
  const rows = Array.from({ length: runs }, (_, i) => i);
  return (
    <AbsoluteFill style={{ fontFamily: T.font }}>
      <div style={{ position: "absolute", left: 140, top: 470, width: 300, padding: "26px 30px", borderRadius: 20, background: "rgba(22,25,37,0.95)", border: "1.5px solid rgba(255,225,77,0.6)", color: T.ink, fontSize: 28 }}>
        <div style={{ color: "#FFE14D", fontFamily: T.mono, fontSize: 20 }}>temperature = 0</div>
        <div style={{ marginTop: 8 }}>same prompt</div>
      </div>
      {rows.map((i) => {
        const p = interpolate(frame, [10 + i * 7, 28 + i * 7], [0, 1], clamp);
        const y = 130 + i * 120;
        const batch = 1 + ((i * 7 + 3) % 5);
        const ok = i < same;
        const reveal = frame > 50 + i * 7;
        return (
          <div key={i} style={{ position: "absolute", left: 500, top: y, display: "flex", alignItems: "center", gap: 26, opacity: p, transform: `translateX(${(1 - p) * -60}px)` }}>
            <div style={{ display: "flex", gap: 6 }}>
              {Array.from({ length: batch }, (_, k) => <div key={k} style={{ width: 30, height: 60, borderRadius: 6, background: k === 0 ? "#FFE14D" : "rgba(139,108,255,0.55)" }} />)}
            </div>
            <div style={{ width: 160, color: T.muted, fontFamily: T.mono, fontSize: 22 }}>batch of {batch}</div>
            <div style={{ width: 420, padding: "16px 24px", borderRadius: 14, background: "rgba(22,25,37,0.95)", border: `1.5px solid ${reveal ? (ok ? "rgba(63,211,193,0.8)" : "rgba(255,107,107,0.8)") : "rgba(255,255,255,0.12)"}`, color: T.soft, fontFamily: T.mono, fontSize: 24 }}>
              output {ok ? "a91f…c03e" : `${(i * 2654435761 >>> 0).toString(16).slice(0, 4)}…${(i * 40503).toString(16).slice(0, 4)}`}
            </div>
            {reveal && <div style={{ fontSize: 40, color: ok ? "#3FD3C1" : "#FF6B6B" }}>{ok ? "=" : "≠"}</div>}
          </div>
        );
      })}
      {stat && (
        <div style={{ position: "absolute", right: 90, top: 360, width: 380, textAlign: "right", opacity: interpolate(frame, [96, 112], [0, 1], clamp) }}>
          <div style={{ color: "#FFE14D", fontFamily: T.display, fontSize: 140, fontWeight: 800 }}>{stat}</div>
          <div style={{ color: T.soft, fontSize: 30 }}>identical, byte for byte</div>
        </div>
      )}
      {caption && <Caption text={caption} at={110} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- cache TTL

/** Two cache timers side by side; the short one expires and rebuild cost ticks up. */
export const CacheTTL: React.FC<{ a: { name: string; minutes: number; entity?: string }; b: { name: string; minutes: number; entity?: string }; gapMinutes?: number; logos: Logos; caption?: string }> = ({ a, b, gapMinutes = 10, logos, caption }) => {
  const frame = useCurrentFrame();
  const sim = interpolate(frame, [20, 140], [0, gapMinutes], clamp);
  const Dial: React.FC<{ c: typeof a }> = ({ c }) => {
    const left = Math.max(0, c.minutes - sim);
    const expired = left <= 0;
    const frac = left / c.minutes;
    const R = 150, L = 2 * Math.PI * R;
    return (
      <div style={{ width: 560, display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}><Badge logo={c.entity ? logos[c.entity] : undefined} size={60} /><div style={{ color: T.ink, fontSize: 36, fontWeight: 700 }}>{c.name}</div></div>
        <div style={{ position: "relative", width: 360, height: 360 }}>
          <svg width={360} height={360}>
            <circle cx={180} cy={180} r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={22} />
            <circle cx={180} cy={180} r={R} fill="none" stroke={expired ? "#FF6B6B" : "#3FD3C1"} strokeWidth={22} strokeLinecap="round" strokeDasharray={`${L * frac} ${L}`} transform="rotate(-90 180 180)" />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <div style={{ color: expired ? "#FF6B6B" : T.ink, fontFamily: T.display, fontSize: 70, fontWeight: 800 }}>{expired ? "expired" : `${left.toFixed(1)}m`}</div>
            <div style={{ color: T.muted, fontSize: 24 }}>cache TTL {c.minutes} min</div>
          </div>
        </div>
        <div style={{ height: 60, color: expired ? "#FF9F95" : "#7DF0DF", fontFamily: T.mono, fontSize: 30 }}>{expired ? "cache miss: full price again" : "cache hit"}</div>
      </div>
    );
  };
  const e = useEnter("blur", 0);
  return (
    <AbsoluteFill style={{ ...e, alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      <div style={{ position: "absolute", top: 120, color: T.muted, fontFamily: T.mono, fontSize: 28 }}>idle for {sim.toFixed(0)} min</div>
      <div style={{ display: "flex", gap: 160 }}><Dial c={a} /><Dial c={b} /></div>
      {caption && <Caption text={caption} at={120} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- zero-ETL

/** Source → ETL box → target; the box breaks apart and the ends connect directly. */
export const ZeroETL: React.FC<{ from: string; to: string; middle?: string; logos: Logos; caption?: string }> = ({ from, to, middle = "ETL pipeline", logos, caption }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const breakT = interpolate(frame, [50, 72], [0, 1], clamp);
  const join = spring({ frame: frame - 72, fps, config: { damping: 200 }, durationInFrames: 20 });
  const shake = frame > 34 && frame < 50 ? Math.sin(frame * 2.3) * 7 : 0;
  const End: React.FC<{ name: string; x: number; delay: number }> = ({ name, x, delay }) => {
    const e = useEnter("pop", delay);
    return (
      <div style={{ ...e, position: "absolute", left: x - 140, top: 400, width: 280, height: 280, borderRadius: 40, background: "linear-gradient(160deg, rgba(60,45,140,0.9), rgba(22,25,37,0.95))", border: "2px solid rgba(190,160,255,0.45)", boxShadow: "0 0 60px rgba(110,80,240,0.45)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18 }}>
        <Badge logo={logos[name]} size={100} />
        <div style={{ color: T.ink, fontSize: 30, fontWeight: 650, textAlign: "center", padding: "0 12px" }}>{name}</div>
      </div>
    );
  };
  return (
    <AbsoluteFill style={{ fontFamily: T.font }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {breakT < 1 && (
          <>
            <line x1={540} y1={540} x2={780} y2={540} stroke="rgba(255,255,255,0.35)" strokeWidth={4} strokeDasharray="10 8" />
            <line x1={1140} y1={540} x2={1380} y2={540} stroke="rgba(255,255,255,0.35)" strokeWidth={4} strokeDasharray="10 8" />
          </>
        )}
        {join > 0 && <line x1={540} y1={540} x2={540 + 840 * join} y2={540} stroke="#3FD3C1" strokeWidth={7} strokeLinecap="round" style={{ filter: "drop-shadow(0 0 10px #3FD3C1)" }} />}
        {join >= 1 && Array.from({ length: 8 }, (_, k) => {
          const t = (frame * 0.02 + k / 8) % 1;
          return <circle key={k} cx={540 + 840 * t} cy={540} r={8} fill="#B9F7EE" opacity={Math.sin(t * Math.PI)} />;
        })}
      </svg>
      <End name={from} x={400} delay={4} />
      <End name={to} x={1520} delay={12} />
      {/* The middle box: shakes, then splits into pieces that fall away. */}
      {[0, 1, 2, 3].map((k) => {
        const dx = (k % 2 ? 1 : -1) * breakT * (80 + k * 30);
        const dy = breakT * breakT * (300 + k * 90);
        const r = breakT * (k % 2 ? 25 : -30);
        return (
          <div key={k} style={{ position: "absolute", left: 780 + shake, top: 450, width: 360, height: 180, borderRadius: 24, background: "rgba(80,30,40,0.92)", border: "2px solid rgba(255,107,107,0.7)", clipPath: ["inset(0 50% 50% 0)", "inset(0 0 50% 50%)", "inset(50% 50% 0 0)", "inset(50% 0 0 50%)"][k], transform: `translate(${dx}px, ${dy}px) rotate(${r}deg)`, opacity: 1 - breakT * 0.9, display: "flex", alignItems: "center", justifyContent: "center", color: "#FFB4AC", fontSize: 34, fontWeight: 700 }}>
            {middle}
          </div>
        );
      })}
      {caption && <Caption text={caption} at={86} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- engine swap

/** A service box opens; the old engine slides out and the new one locks in. */
export const EngineSwap: React.FC<{ service: string; oldEngine: string; newEngine: string; logos: Logos; gain?: string; caption?: string }> = ({ service, oldEngine, newEngine, logos, gain, caption }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const open = interpolate(frame, [20, 36], [0, 1], { ...clamp, easing: ease });
  const out = interpolate(frame, [36, 56], [0, 1], { ...clamp, easing: (x) => x * x });
  const inn = spring({ frame: frame - 56, fps, config: { damping: 12, stiffness: 140 } });
  const close = interpolate(frame, [74, 88], [0, 1], { ...clamp, easing: ease });
  const lid = open * (1 - close);
  const box = useEnter("rise", 0);
  const speed = interpolate(frame, [88, 120], [0, 1], { ...clamp, easing: ease });
  const Engine: React.FC<{ name: string; style: React.CSSProperties; glow: string }> = ({ name, style, glow }) => (
    <div style={{ position: "absolute", left: 160, top: 150, width: 400, height: 170, borderRadius: 22, background: "rgba(30,34,52,0.95)", border: `2px solid ${glow}`, boxShadow: `0 0 40px ${glow}`, display: "flex", alignItems: "center", gap: 22, padding: "0 30px", ...style }}>
      <Badge logo={logos[name]} size={90} />
      <div style={{ color: T.ink, fontSize: 36, fontWeight: 700 }}>{name}</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: T.font }}>
      <div style={{ ...box, position: "relative", width: 720, height: 420 }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: 34, background: "linear-gradient(160deg, rgba(40,46,74,0.95), rgba(18,20,31,0.98))", border: "2px solid rgba(190,160,255,0.4)", boxShadow: "0 0 70px rgba(110,80,240,0.3)", overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 30, top: 26, display: "flex", alignItems: "center", gap: 14, color: T.soft, fontSize: 30, fontWeight: 650 }}><Badge logo={logos[service]} size={48} />{service}</div>
          {frame < 56 && <Engine name={oldEngine} glow="rgba(255,255,255,0.2)" style={{ transform: `translateY(${out * 420}px) rotate(${out * 12}deg)`, opacity: 1 - out }} />}
          {frame >= 50 && <Engine name={newEngine} glow="rgba(63,211,193,0.7)" style={{ transform: `translateY(${(1 - inn) * -420}px)` }} />}
        </div>
        <div style={{ position: "absolute", left: 0, top: -6, width: 720, height: 18, borderRadius: 9, background: "#B9A2FF", transformOrigin: "left center", transform: `rotate(${-lid * 28}deg)`, boxShadow: "0 0 20px rgba(185,162,255,0.6)" }} />
      </div>
      {gain && (
        <div style={{ position: "absolute", right: 170, top: 420, opacity: speed, textAlign: "center" }}>
          <svg width={240} height={140}>
            <path d="M20 130 A100 100 0 0 1 220 130" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={16} />
            <path d="M20 130 A100 100 0 0 1 220 130" fill="none" stroke="#3FD3C1" strokeWidth={16} strokeDasharray={`${314 * speed} 400`} strokeLinecap="round" />
          </svg>
          <div style={{ color: "#7DF0DF", fontFamily: T.display, fontSize: 58, fontWeight: 800 }}>{gain}</div>
        </div>
      )}
      {caption && <Caption text={caption} at={96} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- focus zoom

/** Pushes in on a point of whatever it wraps (a page, a card), then holds. */
export const FocusZoom: React.FC<{ x: number; y: number; at?: number; to?: number; children: React.ReactNode }> = ({ x, y, at = 30, to = 2.1, children }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [at, at + 30], [0, 1], { ...clamp, easing: (v) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2) });
  const z = 1 + (to - 1) * t;
  return (
    <AbsoluteFill style={{ transformOrigin: `${x}px ${y}px`, transform: `scale(${z})` }}>
      {children}
    </AbsoluteFill>
  );
};
