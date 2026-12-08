import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { makeNoise3D, rng } from "./noise.js";
import { T, tone, type ToneName } from "./theme.js";

/**
 * Procedural, code-drawn backdrops and explainers. They cost nothing, render
 * the same every time, carry no text or logos of their own, and use the
 * channel palette, so they add motion variety without AI-generated footage.
 *
 * - DotField: a grid of dots breathing with a noise field (calm backdrop).
 * - Streamlines: curves flowing through a noise field (data in motion).
 * - EmbeddingCloud: a rotating 3D point cloud with clusters; a query point
 *   flies in and links to its nearest neighbours (embeddings / vector search).
 * - Bumper: a section divider built on Streamlines (lab only: the episode
 *   deliberately has no section cards).
 */

const W = 1920;
const H = 1080;

/** Dots on a grid; size and brightness follow a slowly moving noise field. */
export const DotField: React.FC<{ mood?: ToneName; spacing?: number; speed?: number; seed?: number; opacity?: number }> = ({ mood = "neutral", spacing = 34, speed = 1, seed = 7, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const noise = useMemo(() => makeNoise3D(seed), [seed]);
  const c = tone(mood);
  const cols = Math.ceil(W / spacing) + 1;
  const rows = Math.ceil(H / spacing) + 1;
  const t = frame * 0.012 * speed;
  // A soft ring that sweeps outwards every 4 seconds.
  const ring = ((frame % 120) / 120) * 1400;
  const dots: React.ReactNode[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * spacing, y = j * spacing;
      // Stretch the noise (it rarely leaves ±0.5) to use the full 0–1 range.
      const n = Math.min(1, Math.max(0, noise(i * 0.08, j * 0.08, t) * 1.1 + 0.5));
      const d = Math.hypot(x - W / 2, y - H / 2);
      const pulse = Math.max(0, 1 - Math.abs(d - ring) / 90) * 0.6;
      const r = 1.2 + n * n * 4.2 + pulse * 2;
      const a = 0.14 + n * n * 0.8 + pulse;
      dots.push(<circle key={`${i}-${j}`} cx={x} cy={y} r={r} fill={n > 0.66 ? c.value : "#8E97B8"} opacity={Math.min(1, a)} />);
    }
  }
  return (
    <AbsoluteFill style={{ backgroundColor: T.bg, opacity }}>
      <svg width={W} height={H}>{dots}</svg>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.75) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Curves traced through a noise field; dashes travel along them. */
export const Streamlines: React.FC<{ mood?: ToneName; count?: number; steps?: number; speed?: number; seed?: number; opacity?: number }> = ({ mood = "neutral", count = 150, steps = 46, speed = 1, seed = 11, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const noise = useMemo(() => makeNoise3D(seed), [seed]);
  const seeds = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: count }, () => ({ x: r() * W, y: r() * H, hue: r(), w: 0.8 + r() * 1.8 }));
  }, [seed, count]);
  const c = tone(mood);
  const t = frame * 0.004 * speed;
  const scale = 0.0016;
  const stepLen = 14;
  const paths = seeds.map((s, k) => {
    let x = s.x, y = s.y;
    let d = `M${x.toFixed(1)},${y.toFixed(1)}`;
    for (let i = 0; i < steps; i++) {
      // Mostly left-to-right drift, bent by the noise field.
      const a = noise(x * scale, y * scale, t) * Math.PI * 1.4;
      x += Math.cos(a) * stepLen;
      y += Math.sin(a) * stepLen;
      d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
    }
    const color = s.hue > 0.82 ? c.value : s.hue > 0.5 ? c.to : "#5B648A";
    return <path key={k} d={d} fill="none" stroke={color} strokeWidth={s.w} strokeLinecap="round" strokeDasharray="60 260" strokeDashoffset={-(frame * 6 * speed + k * 37)} opacity={0.25 + s.hue * 0.55} />;
  });
  return (
    <AbsoluteFill style={{ backgroundColor: T.bg, opacity }}>
      <svg width={W} height={H} style={{ filter: `drop-shadow(0 0 6px ${c.glow})` }}>{paths}</svg>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,0.8) 100%)" }} />
    </AbsoluteFill>
  );
};

interface P3 { x: number; y: number; z: number; cluster: number }

/**
 * Points in a few clusters, slowly rotating in 3D. After `queryAt` frames a
 * bright query point flies in and connects to its `k` nearest neighbours.
 * Labels (optional) name the clusters, e.g. ["sports", "finance", "code"].
 */
export const EmbeddingCloud: React.FC<{ labels?: string[]; queryLabel?: string; k?: number; queryAt?: number; seed?: number }> = ({ labels = [], queryLabel, k = 5, queryAt = 60, seed = 3 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const clusters = Math.max(3, labels.length || 4);
  const palette = [T.tones.neutral.to, T.tones.good.to, T.amber, T.tones.risk.to, "#B38CFF", "#5FB8FF"];
  const { pts, centers, query } = useMemo(() => {
    const r = rng(seed);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
    const centers = Array.from({ length: clusters }, (_, i) => {
      const a = (i / clusters) * Math.PI * 2 + 0.4;
      return { x: Math.cos(a) * 320, y: (i % 2 ? 1 : -1) * (90 + r() * 70), z: Math.sin(a) * 320 };
    });
    const pts: P3[] = [];
    for (let c = 0; c < clusters; c++) for (let i = 0; i < 110; i++) pts.push({ x: centers[c]!.x + gauss() * 60, y: centers[c]!.y + gauss() * 60, z: centers[c]!.z + gauss() * 60, cluster: c });
    const qc = centers[0]!;
    const query = { x: qc.x + 30, y: qc.y - 20, z: qc.z + 10 };
    return { pts, centers, query };
  }, [seed, clusters]);
  const angle = frame * 0.006;
  const tilt = 0.32;
  const project = (p: { x: number; y: number; z: number }) => {
    const cx = Math.cos(angle) * p.x + Math.sin(angle) * p.z;
    const cz = -Math.sin(angle) * p.x + Math.cos(angle) * p.z;
    const cy = Math.cos(tilt) * p.y - Math.sin(tilt) * cz;
    const z2 = Math.sin(tilt) * p.y + Math.cos(tilt) * cz;
    const f = 1100 / (1100 + z2);
    return { sx: W / 2 + cx * f * 1.25, sy: H / 2 + cy * f * 1.25, f, z: z2 };
  };
  const appear = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 40 });
  const q = spring({ frame: frame - queryAt, fps, config: { damping: 18, stiffness: 90 } });
  const links = interpolate(frame, [queryAt + 20, queryAt + 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const nearest = useMemo(() => pts.map((p, i) => ({ i, d: Math.hypot(p.x - query.x, p.y - query.y, p.z - query.z) })).sort((a, b) => a.d - b.d).slice(0, k).map((x) => x.i), [pts, query, k]);
  const projected = pts.map((p, i) => ({ ...project(p), c: p.cluster, i })).sort((a, b) => b.z - a.z);
  // The query flies in from the camera side.
  const qStart = { x: query.x + 700, y: query.y - 500, z: query.z - 600 };
  const qp = project({ x: qStart.x + (query.x - qStart.x) * q, y: qStart.y + (query.y - qStart.y) * q, z: qStart.z + (query.z - qStart.z) * q });
  return (
    <AbsoluteFill style={{ backgroundColor: T.bg }}>
      <DotField opacity={0.35} spacing={40} speed={0.5} />
      <svg width={W} height={H} style={{ position: "absolute", opacity: appear }}>
        {projected.map((p) => {
          const hit = frame > queryAt && nearest.includes(p.i);
          return <circle key={p.i} cx={p.sx} cy={p.sy} r={(hit ? 7 : 3.6) * p.f} fill={palette[p.c % palette.length]} opacity={0.35 + 0.5 * Math.min(1, p.f)} />;
        })}
        {frame > queryAt && nearest.map((i) => {
          const a = project(pts[i]!);
          return <line key={i} x1={qp.sx} y1={qp.sy} x2={qp.sx + (a.sx - qp.sx) * links} y2={qp.sy + (a.sy - qp.sy) * links} stroke={T.marker} strokeWidth={2.5} opacity={0.9} />;
        })}
        {frame > queryAt && (
          <g>
            <circle cx={qp.sx} cy={qp.sy} r={30 * qp.f} fill="none" stroke={T.marker} strokeWidth={2} opacity={0.6 + 0.4 * Math.sin(frame / 6)} />
            <circle cx={qp.sx} cy={qp.sy} r={11 * qp.f} fill={T.marker} />
          </g>
        )}
      </svg>
      {labels.map((l, i) => {
        const c = project({ x: centers[i]!.x, y: centers[i]!.y - 150, z: centers[i]!.z });
        return (
          <div key={l} style={{ position: "absolute", left: c.sx, top: c.sy, transform: "translate(-50%, -50%)", opacity: appear * 0.9, fontFamily: T.mono, fontSize: 26 * c.f, color: palette[i % palette.length], letterSpacing: "0.04em", whiteSpace: "nowrap" }}>{l}</div>
        );
      })}
      {queryLabel && frame > queryAt && (
        <div style={{ position: "absolute", left: qp.sx + 26, top: qp.sy - 64, fontFamily: T.mono, fontSize: 28, color: "#111", background: T.marker, padding: "6px 14px", borderRadius: 8, opacity: Math.min(1, q), whiteSpace: "nowrap" }}>{queryLabel}</div>
      )}
    </AbsoluteFill>
  );
};

/** Section divider: flowing lines, a big number and the section title wiping in. */
export const Bumper: React.FC<{ index: number; title: string; kicker?: string; mood?: ToneName }> = ({ index, title, kicker, mood = "neutral" }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const inP = spring({ frame: frame - 6, fps, config: { damping: 200 }, durationInFrames: 22 });
  const numP = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });
  const out = interpolate(frame, [durationInFrames - 12, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const c = tone(mood);
  return (
    <AbsoluteFill>
      <Streamlines mood={mood} speed={1.6} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: out }}>
        <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
          <div style={{ fontFamily: T.display, fontWeight: 700, fontSize: 260, lineHeight: 1, color: "transparent", WebkitTextStroke: `3px ${c.value}`, transform: `scale(${0.6 + 0.4 * numP})`, opacity: Math.min(1, numP) }}>{String(index).padStart(2, "0")}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, clipPath: `inset(0 ${(1 - inP) * 100}% 0 0)` }}>
            {kicker && <div style={{ fontFamily: T.mono, fontSize: 30, color: c.value, letterSpacing: "0.18em", textTransform: "uppercase" }}>{kicker}</div>}
            <div style={{ fontFamily: T.display, fontWeight: 700, fontSize: 92, color: T.ink, maxWidth: 1100, lineHeight: 1.04 }}>{title}</div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
