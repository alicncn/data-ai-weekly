import React from "react";
import { AbsoluteFill } from "remotion";
import { Chip, Logo, useEnter } from "./components.js";
import { theme } from "./theme.js";
import type { Scene } from "./model.js";

const headingSize = (text: string) => (text.length > 70 ? 58 : text.length > 45 ? 66 : 76);

const Bullet: React.FC<{ text: string; at: number }> = ({ text, at }) => {
  const style = useEnter(at, 30);
  return (
    <div style={{ ...style, display: "flex", gap: 24, alignItems: "flex-start" }}>
      <div style={{ marginTop: 16, width: 14, height: 14, borderRadius: 3, background: theme.accent, flexShrink: 0, transform: "rotate(45deg)" }} />
      <div style={{ fontSize: 40, lineHeight: 1.3, color: theme.text, fontWeight: 500 }}>{text}</div>
    </div>
  );
};

const TermCard: React.FC<{ term: string; explanation: string; at: number }> = ({ term, explanation, at }) => {
  const style = useEnter(at, 30);
  return (
    <div style={{ ...style, padding: "30px 34px", borderRadius: 20, background: theme.panel, border: `1.5px solid ${theme.panelBorder}`, borderLeft: `5px solid ${theme.accent2}` }}>
      <div style={{ fontFamily: theme.mono, fontSize: 20, letterSpacing: "0.14em", color: theme.accent2, fontWeight: 600 }}>TERM</div>
      <div style={{ marginTop: 10, fontSize: 34, fontWeight: 700, color: theme.text }}>{term}</div>
      <div style={{ marginTop: 10, fontSize: 27, lineHeight: 1.4, color: "#C3CAD9" }}>{explanation}</div>
    </div>
  );
};

export const StoryScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const head = useEnter(4);
  const chip = useEnter(0, 12);
  const src = useEnter(10, 12);
  const hasTerms = scene.terms.length > 0;
  return (
    <AbsoluteFill style={{ padding: `170px ${theme.padX}px 120px`, fontFamily: theme.font, flexDirection: "row", gap: 80 }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <div style={chip}><Chip color={scene.type === "deep-dive" ? theme.accent2 : theme.accent}>{scene.label}</Chip></div>
        <div style={{ ...head, marginTop: 36, fontSize: headingSize(scene.heading), lineHeight: 1.12, fontWeight: 750, color: theme.text, letterSpacing: "-0.015em" }}>
          {scene.heading}
        </div>
        {scene.sources.length > 0 && (
          <div style={{ ...src, marginTop: 28, fontSize: 26, color: theme.muted, display: "flex", flexWrap: "wrap", gap: "6px 24px" }}>
            {scene.sources.slice(0, 4).map((s) => (
              <span key={s.n}><span style={{ fontFamily: theme.mono, color: theme.accent }}>[{s.n}]</span> {s.source}</span>
            ))}
          </div>
        )}
        <div style={{ marginTop: 56, display: "flex", flexDirection: "column", gap: 30 }}>
          {scene.bullets.map((b, i) => <Bullet key={i} text={b.text} at={b.at} />)}
        </div>
      </div>
      {hasTerms && (
        <div style={{ width: 600, display: "flex", flexDirection: "column", justifyContent: "center", gap: 32 }}>
          {scene.terms.map((t, i) => <TermCard key={i} term={t.term} explanation={t.explanation} at={t.at} />)}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const IntroScene: React.FC<{ scene: Scene; title: string; week: string; dateRange?: string }> = ({ scene, title, week, dateRange }) => {
  const logo = useEnter(0, 16);
  const meta = useEnter(8, 16);
  const head = useEnter(14);
  return (
    <AbsoluteFill style={{ padding: `0 ${theme.padX}px`, fontFamily: theme.font, justifyContent: "center" }}>
      <div style={logo}><Logo size={64} /></div>
      <div style={{ ...meta, marginTop: 28, fontFamily: theme.mono, fontSize: 28, color: theme.accent, letterSpacing: "0.12em" }}>
        {week}{dateRange ? ` · ${dateRange}` : ""}
      </div>
      <div style={{ ...head, marginTop: 40, maxWidth: 1500, fontSize: 70, lineHeight: 1.12, fontWeight: 750, color: theme.text, letterSpacing: "-0.015em" }}>{title}</div>
      <div style={{ marginTop: 64, display: "flex", flexDirection: "column", gap: 26 }}>
        {scene.bullets.map((b, i) => <Bullet key={i} text={b.text} at={Math.max(b.at, 40 + i * 25)} />)}
      </div>
    </AbsoluteFill>
  );
};

const BulletLine: React.FC<{ text: string; at: number }> = ({ text, at }) => (
  <div style={{ ...useEnter(at, 16), fontSize: 38, color: "#C3CAD9" }}>{text}</div>
);

export const OutroScene: React.FC<{ scene: Scene; week: string }> = ({ scene, week }) => {
  const a = useEnter(0);
  const b = useEnter(10);
  return (
    <AbsoluteFill style={{ padding: `0 ${theme.padX}px`, fontFamily: theme.font, justifyContent: "center", alignItems: "center", textAlign: "center" }}>
      <div style={a}><Logo size={56} /></div>
      <div style={{ ...b, marginTop: 48, fontSize: 84, fontWeight: 800, color: theme.text, letterSpacing: "-0.02em" }}>{scene.heading}</div>
      <div style={{ marginTop: 56, display: "flex", flexDirection: "column", gap: 22, alignItems: "center" }}>
        {scene.bullets.map((x, i) => (
          <BulletLine key={i} text={x.text} at={20 + i * 15} />
        ))}
      </div>
    </AbsoluteFill>
  );
};
