import React from "react";
import { AbsoluteFill } from "remotion";
import type { LogoData } from "../timeline.js";
import { Masthead } from "./FrontPage.js";
import { Ambient, Badge } from "./primitives.js";
import { T } from "./theme.js";

export interface ThumbnailProps {
  lines: { text: string; accent?: boolean }[];
  logos: LogoData[];
  /** e.g. "2026 · W50" */
  week: string;
}

export const THUMB_W = 1280;
export const THUMB_H = 720;

/**
 * YouTube thumbnail (1280×720): the channel nameplate, 1-3 huge lines with
 * one of them on the yellow marker (the only bright patch), and 1-2 big logo
 * badges. Built to read at 320 px wide on a phone.
 */
export const Thumbnail: React.FC<ThumbnailProps> = ({ lines, logos, week }) => {
  const n = Math.max(1, lines.length);
  const longest = Math.max(...lines.map((l) => l.text.length), 6);
  // As big as the longest line allows in ~760 px, capped by how many lines there are.
  const size = Math.min(n === 1 ? 170 : n === 2 ? 140 : 112, Math.floor(1400 / longest));
  return (
    <AbsoluteFill style={{ background: T.bg, fontFamily: T.font, overflow: "hidden" }}>
      <Ambient mood="neutral" />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 78% 50%, rgba(122,77,240,0.35), transparent 55%)" }} />
      <div style={{ position: "absolute", left: 64, top: 48, display: "flex", alignItems: "center", gap: 18 }}>
        <Masthead size={44} color={T.ink} />
        <div style={{ fontFamily: T.mono, fontSize: 24, color: T.soft, letterSpacing: "0.08em", border: `1.5px solid ${T.panelBorder}`, padding: "4px 12px", borderRadius: 8 }}>{week}</div>
      </div>
      <div style={{ position: "absolute", left: 64, top: 150, bottom: 60, width: 780, display: "flex", flexDirection: "column", justifyContent: "center", gap: size * 0.12 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ display: "flex" }}>
            <span
              style={{
                fontFamily: T.display, fontWeight: 700, fontSize: size, lineHeight: 1.02, letterSpacing: "-0.025em",
                color: l.accent ? "#111" : T.ink,
                background: l.accent ? T.marker : "transparent",
                padding: l.accent ? `0 ${size * 0.12}px` : 0,
                marginLeft: l.accent ? -size * 0.12 : 0,
                borderRadius: l.accent ? size * 0.06 : 0,
                boxDecorationBreak: "clone",
                textShadow: l.accent ? "none" : "0 6px 30px rgba(0,0,0,0.6)",
              }}
            >
              {l.text}
            </span>
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", right: 70, top: 0, bottom: 0, width: 360, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 40 }}>
        {logos.slice(0, 2).map((logo, i) => (
          <div key={i} style={{ transform: `rotate(${i ? 5 : -5}deg)`, filter: "drop-shadow(0 18px 40px rgba(60,20,160,0.6))" }}>
            <Badge logo={logo} size={logos.length > 1 ? 220 : 300} />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
