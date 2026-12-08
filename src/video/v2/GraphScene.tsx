import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import type { Script } from "../../script/schema.js";
import { graphState, type EpisodeProps, type GraphLayout, type NodeBox } from "../timeline.js";
import { Badge, Port, useProgress } from "./primitives.js";
import { T, tone } from "./theme.js";

type Seg = Script["segments"][number];

/** Count the first number in a string up from 0, keeping its decimals and the text around it. */
export function countUp(value: string, p: number): string {
  const m = value.match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return value;
  const raw = m[1]!;
  const sep = raw.includes(",") ? "," : ".";
  const decimals = raw.split(/[.,]/)[1]?.length ?? 0;
  const n = Number(raw.replace(",", ".")) * Math.min(1, p);
  return value.replace(raw, n.toFixed(decimals).replace(".", sep));
}

const center = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

function ports(a: NodeBox, b: NodeBox) {
  const ca = center(a), cb = center(b);
  if (Math.abs(ca.x - cb.x) < 40) {
    const down = cb.y > ca.y;
    const p1 = { x: ca.x, y: down ? a.y + a.h : a.y };
    const p2 = { x: cb.x, y: down ? b.y : b.y + b.h };
    const dy = (p2.y - p1.y) / 2;
    return { p1, p2, d: `M${p1.x} ${p1.y} C${p1.x} ${p1.y + dy} ${p2.x} ${p2.y - dy} ${p2.x} ${p2.y}` };
  }
  const right = cb.x > ca.x;
  const p1 = { x: right ? a.x + a.w : a.x, y: ca.y };
  const p2 = { x: right ? b.x : b.x + b.w, y: cb.y };
  const dx = (p2.x - p1.x) / 2;
  return { p1, p2, d: `M${p1.x} ${p1.y} C${p1.x + dx} ${p1.y} ${p2.x - dx} ${p2.y} ${p2.x} ${p2.y}` };
}

const NodeView: React.FC<{ box: NodeBox; node: ReturnType<typeof graphState>["nodes"][number]; fresh: boolean; order: number; dim: boolean; props: EpisodeProps }> = ({ box, node, fresh, order, dim, props }) => {
  const delay = fresh ? 4 + order * 7 : -100;
  const p = useProgress(delay, 16);
  const count = useProgress(delay + 10, 40);
  const tn = tone(node.tone);
  const logo = node.entity ? props.logos[node.entity] : undefined;
  const icon = !logo && node.icon ? props.icons[node.icon] : undefined;
  const style: React.CSSProperties = {
    position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h,
    opacity: p * (dim ? 0.42 : 1),
    transform: `scale(${0.9 + 0.1 * p})`,
    filter: dim ? "blur(5px)" : p < 0.99 ? `blur(${(1 - p) * 10}px)` : undefined,
    fontFamily: T.font,
  };
  const head = (
    <div style={{ height: box.card ? 76 : box.h, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14px 0 26px", background: `linear-gradient(100deg, ${tn.from}, ${tn.to})`, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(260px 80px at 40% 50%, rgba(255,255,255,0.28), transparent 70%)" }} />
      <div style={{ position: "relative", color: tn.text, fontSize: box.card ? 27 : 30, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginRight: 14 }}>{node.label}</div>
      <div style={{ position: "relative" }}><Badge logo={logo} icon={icon} size={box.card ? 52 : 54} /></div>
    </div>
  );
  return (
    <div style={style}>
      <div style={{ width: "100%", height: "100%", borderRadius: 22, overflow: "hidden", boxShadow: `0 0 ${dim ? 0 : 46}px ${tn.glow}, 0 18px 40px rgba(0,0,0,0.45)`, border: "1.5px solid rgba(255,255,255,0.22)", background: T.panel }}>
        {head}
        {box.card && (
          <div style={{ height: box.h - 76, display: "flex", alignItems: "center", padding: "0 26px", color: tn.value, fontFamily: T.display, fontSize: 46, fontWeight: 700 }}>
            {countUp(node.value ?? "", count)}
          </div>
        )}
      </div>
    </div>
  );
};

export const GraphScene: React.FC<{ seg: Seg; beatIndex: number; layout: GraphLayout; props: EpisodeProps; durationInFrames: number }> = ({ seg, beatIndex, layout, props }) => {
  const frame = useCurrentFrame();
  const state = graphState(seg, beatIndex);
  const prevIdx = seg.beats.slice(0, beatIndex).map((b, k) => (b.kind === "graph" ? k : -1)).filter((k) => k >= 0).at(-1);
  const prev = prevIdx === undefined ? undefined : graphState(seg, prevIdx);

  // Camera: ease from the previous focus to this one.
  const focusOf = (id?: string) => (id && layout.nodes[id] ? center(layout.nodes[id]!) : { x: 960, y: 555 });
  const a = focusOf(prev?.focus ?? state.focus), b = focusOf(state.focus);
  const k = interpolate(frame, [0, 24], [0, 1], { extrapolateRight: "clamp" });
  const ease = 1 - Math.pow(1 - k, 3);
  const fx = a.x + (b.x - a.x) * ease, fy = a.y + (b.y - a.y) * ease;
  const zoom = 1.04 + 0.02 * Math.sin(frame / 90);
  const tx = (960 - fx) * 0.28, ty = (555 - fy) * 0.28;

  const many = state.nodes.length >= 3;
  const fresh = new Set(state.nodes.filter((n) => n.addedAt === beatIndex).map((n) => n.id));
  const sharp = new Set([state.focus, ...fresh].filter(Boolean) as string[]);
  for (const e of state.edges) if (e.addedAt === beatIndex) { sharp.add(e.from); sharp.add(e.to); }

  return (
    <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${zoom})` }}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {state.edges.map((e, i) => {
          const A = layout.nodes[e.from], B = layout.nodes[e.to];
          if (!A || !B) return null;
          const { d } = ports(A, B);
          const isNew = e.addedAt === beatIndex;
          const draw = isNew ? interpolate(frame, [10 + i * 4, 34 + i * 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
          const cut = e.state === "cut";
          const cutFade = cut && isNew ? interpolate(frame, [40, 70], [1, 0.25], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : cut ? 0.25 : 1;
          const color = cut ? "#FF6B6B" : e.state === "new" ? "#5EEAD4" : "rgba(220,215,255,0.75)";
          const dim = many && !(sharp.has(e.from) && sharp.has(e.to));
          return (
            <g key={`${e.from}-${e.to}`} opacity={(dim ? 0.35 : 1) * cutFade}>
              <defs>
                <mask id={`edge-${e.from}-${e.to}`} maskUnits="userSpaceOnUse" x={0} y={0} width={1920} height={1080}>
                  <path d={d} fill="none" stroke="#fff" strokeWidth={10} pathLength={1000} strokeDasharray={`${draw * 1000} 1000`} />
                </mask>
              </defs>
              <path d={d} fill="none" stroke={color} strokeWidth={3} strokeDasharray="10 9" mask={`url(#edge-${e.from}-${e.to})`} />
              {e.label && draw >= 1 && (
                <text x={(center(A).x + center(B).x) / 2} y={(center(A).y + center(B).y) / 2 - 16} textAnchor="middle" fill={T.soft} fontFamily={T.font} fontSize={22}>{e.label}</text>
              )}
              {cut && isNew && frame > 40 && (
                <text x={(center(A).x + center(B).x) / 2} y={(center(A).y + center(B).y) / 2 + 12} textAnchor="middle" fill="#FF6B6B" fontFamily={T.display} fontWeight={700} fontSize={44}>✕</text>
              )}
            </g>
          );
        })}
      </svg>
      {state.edges.map((e) => {
        const A = layout.nodes[e.from], B = layout.nodes[e.to];
        if (!A || !B) return null;
        const { p1, p2 } = ports(A, B);
        return <React.Fragment key={`p-${e.from}-${e.to}`}><Port x={p1.x} y={p1.y} /><Port x={p2.x} y={p2.y} /></React.Fragment>;
      })}
      {state.nodes.map((n) => {
        const box = layout.nodes[n.id];
        if (!box) return null;
        const order = [...fresh].indexOf(n.id);
        return <NodeView key={n.id} box={box} node={n} fresh={fresh.has(n.id)} order={Math.max(0, order)} dim={many && !sharp.has(n.id)} props={props} />;
      })}
    </AbsoluteFill>
  );
};
