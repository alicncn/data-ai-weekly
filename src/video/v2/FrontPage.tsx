import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { FrontItem, LogoData } from "../timeline.js";
import { Highlighted } from "./primitives.js";
import { clip } from "./text.js";
import { T } from "./theme.js";

/**
 * The opening front page: every clipping of the episode on one newspaper page
 * under the masthead. The camera starts on the lead clipping, pulls back, then
 * moves to each clipping as the intro names it. Only the data changes weekly.
 */

const PAGE = { w: 1720, h: 980 };
const CANVAS = { w: 1920, h: 1080 };
const OVERVIEW = { cx: PAGE.w / 2, cy: PAGE.h / 2, z: Math.min(CANVAS.w / PAGE.w, CANVAS.h / PAGE.h) * 0.95 };

interface Slot { x: number; y: number; w: number; h: number; rot: number }
interface Placed { item: FrontItem; slot: Slot; seed: number; row?: { y: number; h: number } }

const SLOTS = {
  lead: { x: 40, y: 262, w: 770, h: 430, rot: -1.1 },
  leadTall: { x: 40, y: 262, w: 770, h: 680, rot: -1.1 },
  large: [{ x: 842, y: 262, w: 470, h: 330, rot: 1.3 }, { x: 842, y: 618, w: 470, h: 324, rot: -0.8 }],
  medium: { x: 40, y: 718, w: 770, h: 224, rot: 0.7 },
  column: { x: 1340, y: 262, w: 340, h: 680, rot: 0.4 },
};

/** Where each clipping sits. Extra stories fall into the column. */
export function placeClippings(items: FrontItem[]): { placed: Placed[]; column: FrontItem[] } {
  const placed: Placed[] = [];
  const column: FrontItem[] = [];
  const hasMedium = items.some((i) => i.size === "medium");
  let large = 0, seed = 3;
  for (const item of items) {
    seed += 7;
    if (item.size === "lead") placed.push({ item, slot: hasMedium ? SLOTS.lead : SLOTS.leadTall, seed });
    else if (item.size === "large" && large < SLOTS.large.length) placed.push({ item, slot: SLOTS.large[large++]!, seed });
    else if (item.size === "medium" && !placed.some((p) => p.item.size === "medium")) placed.push({ item, slot: SLOTS.medium, seed });
    else column.push(item);
  }
  const top = 120, rowH = (SLOTS.column.h - top - 30) / Math.max(column.length, 1);
  column.forEach((item, k) => placed.push({ item, slot: SLOTS.column, seed: 99, row: { y: top + rowH * k, h: rowH } }));
  return { placed, column };
}

/** Deterministic 0..1 noise. */
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A torn or scissor-cut paper edge, as a clip-path polygon. */
function tornEdge(seed: number): string {
  const pts: string[] = [];
  const steps = 28;
  const torn = rnd(seed) > 0.4;
  for (let i = 0; i <= steps; i++) pts.push(`${(i / steps) * 100}% ${torn ? rnd(seed + i) * 1.6 : 0}%`);
  for (let i = steps; i >= 0; i--) pts.push(`${(i / steps) * 100}% ${100 - (torn ? 0 : rnd(seed + 50 + i) * 1.8)}%`);
  return `polygon(${pts.join(", ")})`;
}

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

/** A logo printed in ink on paper. */
const InkLogo: React.FC<{ logo?: LogoData; size: number; color?: string }> = ({ logo, size, color = T.paperInk }) => {
  if (logo?.kind === "path") return <svg viewBox={logo.viewBox} width={size} height={size}><path d={logo.path} fill={color} /></svg>;
  if (logo?.kind === "svg" && logo.color)
    return <div style={{ width: size, height: size, display: "flex", borderRadius: size * 0.16, overflow: "hidden" }} dangerouslySetInnerHTML={{ __html: logo.svg.replace("<svg", '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid meet"') }} />;
  if (logo?.kind === "svg")
    return <div style={{ width: size, height: size, display: "flex", filter: "brightness(0)", opacity: 0.88 }} dangerouslySetInnerHTML={{ __html: logo.svg.replace("<svg", '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid meet"') }} />;
  if (logo?.kind === "monogram")
    return <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", border: `2px solid ${color}`, borderRadius: size * 0.18, fontFamily: T.serif, fontWeight: 700, fontSize: size * (logo.text.length > 2 ? 0.32 : 0.42), color }}>{logo.text}</div>;
  return null;
};

/**
 * Paper grain as a small tiled image. Live SVG filters and blend modes inside
 * the zoomed page made Chromium paint tiles wrongly (flashing frames).
 */
const GRAIN_URL = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0.5 0"/></filter><rect width="240" height="240" filter="url(#n)"/></svg>',
)}")`;
const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.35 }) => (
  <div style={{ position: "absolute", inset: 0, backgroundImage: GRAIN_URL, backgroundSize: "240px 240px", opacity, pointerEvents: "none" }} />
);

/** The channel name set like a magazine nameplate. */
export const Masthead: React.FC<{ size: number; color?: string; style?: React.CSSProperties }> = ({ size, color = T.paperInk, style }) => (
  <div style={{ fontFamily: T.masthead, fontWeight: 900, fontSize: size, lineHeight: 1, color, letterSpacing: "-0.015em", whiteSpace: "nowrap", ...style }}>
    Data <span style={{ fontStyle: "italic", fontWeight: 500 }}>&amp;</span> AI Weekly
  </div>
);

const Clipping: React.FC<{
  p: Placed; logos: Record<string, LogoData>; enter: number; lift: number; dim: number; markAt: number; markSeg?: number;
  column?: Placed[];
}> = ({ p, logos, enter, lift, dim, markAt, markSeg, column }) => {
  const { slot, item } = p;
  const on = lift > 0.01;
  const rot = slot.rot * (1 - lift) + (1 - enter) * (slot.rot > 0 ? 7 : -7);
  const scale = (1 + 0.035 * lift) * (1 + (1 - enter) * 0.3);
  const isColumn = !!column;
  return (
    <div
      style={{
        position: "absolute", left: slot.x, top: slot.y, width: slot.w, height: slot.h,
        transform: `rotate(${rot}deg) scale(${scale})`, opacity: enter,
        zIndex: on ? 5 : 1,
      }}
    >
      {/* Shadow on its own layer: clip-path would cut a box-shadow off. */}
      <div style={{ position: "absolute", inset: "6px 4px 2px 4px", boxShadow: `0 ${6 + 18 * lift}px ${14 + 26 * lift}px rgba(0,0,0,${0.35 + 0.25 * lift})` }} />
      <div style={{ position: "absolute", inset: 0, background: "#F7F2E6", clipPath: tornEdge(p.seed), overflow: "hidden" }}>
        <Grain opacity={0.28} />
        {isColumn ? <ColumnBody rows={column!} markSeg={on ? markSeg : undefined} markAt={markAt} /> : <ClipBody item={item} logos={logos} size={item.size} markAt={on ? markAt : 1e9} />}
        {/* Dimming as a paper-coloured veil, not a filter. */}
        <div style={{ position: "absolute", inset: 0, background: "#2a2620", opacity: dim * 0.2, pointerEvents: "none" }} />
      </div>
      {/* A piece of tape on some clippings. */}
      {!isColumn && rnd(p.seed + 3) > 0.45 && (
        <div style={{ position: "absolute", top: -16, left: `${30 + rnd(p.seed + 5) * 40}%`, width: 120, height: 34, background: "rgba(235,225,190,0.55)", transform: `rotate(${(rnd(p.seed + 9) - 0.5) * 16}deg)`, boxShadow: "0 1px 3px rgba(0,0,0,0.15)" }} />
      )}
    </div>
  );
};

const ClipBody: React.FC<{ item: FrontItem; logos: Record<string, LogoData>; size: FrontItem["size"]; markAt: number }> = ({ item, logos, size, markAt }) => {
  const hs = { lead: 60, large: 40, medium: 38, small: 26 }[size];
  const pad = size === "lead" ? 40 : 30;
  const logo = item.publisher ? logos[item.publisher] : undefined;
  const sumLen = { lead: 300, large: 170, medium: 150, small: 0 }[size];
  return (
    <div style={{ position: "absolute", inset: 0, padding: `${pad + 6}px ${pad}px ${pad}px`, color: T.paperInk, fontFamily: T.serif, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: T.font, fontSize: 17, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8A2A1E" }}>
        {item.kicker}
      </div>
      <div style={{ marginTop: 6, height: 2, background: T.paperInk, opacity: 0.8 }} />
      <div style={{ display: "flex", gap: 28, marginTop: 18, flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, fontSize: hs, lineHeight: 1.08, letterSpacing: "-0.01em" }}>
            <Highlighted text={item.headline} phrase={item.headline} at={markAt} ink={T.paperInk} duration={16} />
          </div>
          {sumLen > 0 && item.summary && (
            <div style={{ marginTop: 16, flex: 1, minHeight: 0, overflow: "hidden", fontSize: size === "lead" ? 23 : 19, lineHeight: 1.42, color: "#3B362F", WebkitMaskImage: "linear-gradient(180deg, #000 70%, transparent)", maskImage: "linear-gradient(180deg, #000 70%, transparent)" }}>
              {clip(item.summary, sumLen)}
            </div>
          )}
        </div>
        {size === "lead" && (
          <div style={{ width: 250, flexShrink: 0, borderRadius: 4, background: "#E4DCC8", backgroundImage: "radial-gradient(rgba(26,24,20,0.35) 1.4px, transparent 1.6px)", backgroundSize: "9px 9px", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(26,24,20,0.25)" }}>
            <div style={{ background: "#F7F2E6", padding: 22, borderRadius: 6 }}><InkLogo logo={logo} size={96} /></div>
          </div>
        )}
      </div>
      <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10, fontFamily: T.font, fontSize: 16, color: T.paperMuted }}>
        {size !== "lead" && logo && <InkLogo logo={logo} size={20} color={T.paperMuted} />}
        {[item.publisher, fmtDate(item.date)].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
};

/** "Also this week": briefs and quick hits as a list; the named one gets marked. */
const ColumnBody: React.FC<{ rows: Placed[]; markSeg?: number; markAt: number }> = ({ rows, markSeg, markAt }) => {
  const frame = useCurrentFrame();
  const m = interpolate(frame, [markAt, markAt + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
  <div style={{ position: "absolute", inset: 0, color: T.paperInk, fontFamily: T.serif }}>
    <div style={{ position: "absolute", left: 28, right: 28, top: 40, fontFamily: T.masthead, fontStyle: "italic", fontWeight: 700, fontSize: 36 }}>Also this week</div>
    <div style={{ position: "absolute", left: 28, right: 28, top: 92, height: 2, background: T.paperInk, opacity: 0.8 }} />
    {rows.map(({ item: it, row }) => (
      <div key={it.segment} style={{ position: "absolute", left: 28, right: 28, top: row!.y, height: row!.h, display: "flex", flexDirection: "column", justifyContent: "center", borderBottom: "1px solid rgba(26,24,20,0.2)", overflow: "hidden" }}>
        {markSeg === it.segment && <div style={{ position: "absolute", left: -12, top: 8, bottom: 8, width: `calc(${m * 100}% + 24px)`, background: T.marker, opacity: 0.8, borderRadius: 4 }} />}
        <div style={{ position: "relative" }}>
        <div style={{ fontFamily: T.font, fontSize: 14, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8A2A1E" }}>{it.kicker}</div>
        <div style={{ marginTop: 6, fontWeight: 700, fontSize: rows.length > 4 ? 22 : 26, lineHeight: 1.12 }}>{it.headline}</div>
        {it.publisher && <div style={{ marginTop: 6, fontFamily: T.font, fontSize: 14, color: T.paperMuted }}>{it.publisher}</div>}
        </div>
      </div>
    ))}
  </div>
  );
};

/** Frames at the end of the page spent fading to dark. */
const FADE_OUT = 30;

interface Cam { cx: number; cy: number; z: number }

function camFor(p: Placed): Cam {
  const box = p.row ? { x: p.slot.x, y: p.slot.y + p.row.y - 40, w: p.slot.w, h: p.row.h + 80 } : p.slot;
  const z = Math.max(1.15, Math.min(1.7, Math.min((CANVAS.w * 0.62) / box.w, (CANVAS.h * 0.66) / box.h)));
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2, z };
}

export interface FrontPageProps {
  items: FrontItem[];
  /** Frames relative to the scene start. */
  highlights: { segment: number; from: number }[];
  week: string;
  dateRange?: string;
  logos: Record<string, LogoData>;
  durationInFrames: number;
}

export const FrontPage: React.FC<FrontPageProps> = ({ items, highlights, week, dateRange, logos, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { placed } = placeClippings(items);
  const lead = placed.find((p) => p.item.size === "lead") ?? placed[0];

  // Camera keyframes: close on the lead, pull back, then each highlight.
  // Moves are slow on purpose: a fast camera over high-contrast paper reads
  // as flashing (WCAG 2.3.1). The page ends by fading to dark, not by diving in.
  const keys: { at: number; cam: Cam; dur: number }[] = [{ at: 0, cam: lead ? { ...camFor(lead), z: 2.3 } : OVERVIEW, dur: 1 }];
  keys.push({ at: 8, cam: OVERVIEW, dur: 42 });
  for (const h of highlights) {
    const p = placed.find((x) => x.item.segment === h.segment);
    if (p) keys.push({ at: h.from, cam: camFor(p), dur: 48 });
  }
  const diveAt = durationInFrames - FADE_OUT;
  let cam = keys[0]!.cam;
  for (let k = 1; k < keys.length; k++) {
    const key = keys[k]!;
    if (frame < key.at) break;
    // Even ease (not a spring): the camera never moves fast at any point.
    const t = key.dur <= 1 ? 1 : interpolate(frame - key.at, [0, key.dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) });
    cam = { cx: cam.cx + (key.cam.cx - cam.cx) * t, cy: cam.cy + (key.cam.cy - cam.cy) * t, z: cam.z + (key.cam.z - cam.z) * t };
  }

  const active = [...highlights].reverse().find((h) => h.from <= frame && frame < diveAt);
  // Smooth 0..1 amounts: how lit each clipping is, and how much anything is lit.
  const ramp = (at: number) => interpolate(frame, [at, at + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const spans = highlights.map((h, k) => ({ ...h, to: Math.min(highlights[k + 1]?.from ?? diveAt, diveAt) }));
  const segsOf = (p: Placed) => (p.row ? placed.filter((x) => x.row).map((x) => x.item.segment) : [p.item.segment]);
  const litOf = (p: Placed) => Math.min(1, spans.filter((h) => segsOf(p).includes(h.segment)).reduce((a, h) => a + ramp(h.from) * (1 - ramp(h.to)), 0));
  const anyLit = spans.length ? ramp(spans[0]!.from) * (1 - ramp(diveAt)) : 0;
  const fadeOut = interpolate(frame, [diveAt, durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const rule = interpolate(frame, [14, 44], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const shown = new Set<number>();
  return (
    <AbsoluteFill style={{ background: "radial-gradient(1400px 900px at 50% 40%, #2a2620, #0c0b0a 75%)", overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: PAGE.w, height: PAGE.h, transformOrigin: "0 0", transform: `translate(${CANVAS.w / 2}px, ${CANVAS.h / 2}px) scale(${cam.z}) translate(${-cam.cx}px, ${-cam.cy}px)` }}>
        {/* The page itself. */}
        <div style={{ position: "absolute", inset: 0, background: T.paper, boxShadow: "0 40px 120px rgba(0,0,0,0.7)" }}>
          <Grain />
          <div style={{ position: "absolute", left: 40, right: 40, top: 26, display: "flex", justifyContent: "space-between", fontFamily: T.font, fontSize: 15, letterSpacing: "0.2em", textTransform: "uppercase", color: T.paperMuted }}>
            <span>The week in data &amp; AI</span>
            <span>Every source linked below</span>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 50, display: "flex", justifyContent: "center" }}>
            <Masthead size={128} />
          </div>
          <div style={{ position: "absolute", left: 40, right: 40, top: 196, height: 46, borderTop: `3px solid ${T.paperInk}`, borderBottom: `1px solid ${T.paperInk}`, display: "flex", alignItems: "center", justifyContent: "space-between", fontFamily: T.serif, fontSize: 20, color: T.paperInk, clipPath: `inset(0 ${(1 - rule) * 50}% 0 ${(1 - rule) * 50}%)` }}>
            <span style={{ fontWeight: 700 }}>{week.replace(/^\d{4}-W0?/, "Week ")}</span>
            <span style={{ fontStyle: "italic" }}>{dateRange ?? ""}</span>
            <span>Free edition</span>
          </div>
        </div>
        {placed.map((p, k) => {
          if (p.row) {
            if (shown.has(-1)) return null;
            shown.add(-1);
          }
          const enter = spring({ frame: frame - (10 + k * 5), fps, config: { damping: 16, stiffness: 110 }, durationInFrames: 22 });
          const lift = litOf(p);
          return (
            <Clipping key={k} p={p} logos={logos} enter={enter} lift={lift} dim={Math.max(0, anyLit - lift)} markAt={active?.from ?? 0} markSeg={active?.segment} column={p.row ? placed.filter((x) => x.row) : undefined} />
          );
        })}
      </div>
      {/* One slow fade to the dark of the next scene. */}
      <AbsoluteFill style={{ background: "#0c0b0a", opacity: fadeOut, pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};
