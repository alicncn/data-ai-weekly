import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Ambient } from "./primitives.js";
import { T } from "./theme.js";

/**
 * A real figure from a paper, on a sheet of paper, with its label and a
 * credit line (authors, arXiv id, licence). Optionally the camera moves to a
 * region of interest and dims the rest, so the narration can point at it.
 * The figure is never redrawn or altered: we show the paper's own pixels.
 */
export interface FigureSceneProps {
  /** Image URL, or a file name in the bundle's public folder. */
  src: string;
  /** "Figure 3" */
  label: string;
  /** Short caption in our words (one line); the paper's caption is too long for screen. */
  caption?: string;
  /** e.g. "Figure 3 · Jiang et al. · arXiv:2401.04088 · CC BY 4.0" */
  credit: string;
  /** Region to zoom into, in 0–1 image coordinates. */
  focus?: { x: number; y: number; w: number; h: number };
  /** Frame at which to move to the focus region. */
  focusAt?: number;
  /** Image aspect ratio (width / height); 16:9 if unknown. */
  aspect?: number;
  /** BY-ND licences: show unmodified, so no zoom and no dimming. */
  unmodified?: boolean;
}

export const FigureScene: React.FC<FigureSceneProps> = ({ src, label, caption, credit, focus, focusAt = 75, aspect = 16 / 9, unmodified }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 30 });
  const zoom = focus && !unmodified ? spring({ frame: frame - focusAt, fps, config: { damping: 200 }, durationInFrames: 40 }) : 0;
  // Sheet size: fit within 1500 x 760.
  const maxW = 1500, maxH = 760;
  const w = Math.min(maxW, maxH * aspect);
  const h = w / aspect;
  // Camera: scale so the focus region fills most of the sheet, centred.
  let scale = 1, tx = 0, ty = 0;
  if (focus && zoom > 0) {
    const s = Math.min(0.9 / focus.w, 0.9 / focus.h, 3);
    scale = 1 + (s - 1) * zoom;
    // Centre the region, but never pull the image's edge into view.
    const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    tx = clamp((0.5 - (focus.x + focus.w / 2)) * w * scale, ((scale - 1) * w) / 2);
    ty = clamp((0.5 - (focus.y + focus.h / 2)) * h * scale, ((scale - 1) * h) / 2);
  }
  const drift = interpolate(frame, [0, 600], [0, 1]);
  return (
    <AbsoluteFill>
      <Ambient />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "relative", marginTop: -40, opacity: enter, transform: `perspective(1600px) rotateX(${(1 - enter) * 14}deg) translateY(${(1 - enter) * 60}px) scale(${1 + drift * 0.02})` }}>
          <div style={{ width: w + 60, height: h + 60, borderRadius: 14, background: T.paper, boxShadow: "0 40px 120px rgba(0,0,0,0.6)", overflow: "hidden", position: "relative" }}>
            <div style={{ position: "absolute", left: 30, top: 30, width: w, height: h, overflow: "hidden" }}>
              <div style={{ width: w, height: h, transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: "center" }}>
                <Img src={/^(https?:|data:)/.test(src) ? src : staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                {focus && !unmodified && (
                  <div style={{ position: "absolute", left: `${focus.x * 100}%`, top: `${focus.y * 100}%`, width: `${focus.w * 100}%`, height: `${focus.h * 100}%`, border: `${3 / scale}px solid ${T.markerBlue}`, borderRadius: 6 / scale, boxShadow: `0 0 0 9999px rgba(20,18,14,${0.35 * zoom})`, opacity: zoom }} />
                )}
              </div>
            </div>
          </div>
          <div style={{ position: "absolute", left: 0, top: -58, display: "flex", gap: 16, alignItems: "baseline" }}>
            <span style={{ fontFamily: T.mono, fontSize: 26, color: "#111", background: T.marker, padding: "4px 12px", borderRadius: 6 }}>{label}</span>
            {caption && <span style={{ fontFamily: T.display, fontSize: 34, fontWeight: 600, color: T.ink }}>{caption}</span>}
          </div>
        </div>
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 44, textAlign: "center", fontFamily: T.mono, fontSize: 22, color: T.soft, opacity: enter }}>{credit}</div>
    </AbsoluteFill>
  );
};
