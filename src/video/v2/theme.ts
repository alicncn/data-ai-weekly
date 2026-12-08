export const T = {
  bg: "#0A0D16",
  ink: "#F2F4FA",
  soft: "#B9C0D4",
  muted: "#7D86A0",
  panel: "#161925",
  panelBorder: "rgba(255,255,255,0.08)",
  badge: "linear-gradient(160deg, #6A3DE8, #3E1D9E)",
  badgeBorder: "rgba(190,160,255,0.45)",
  port: "#7A4DF0",
  marker: "#FFE14D",
  markerBlue: "#1626FF",
  amber: "#F5B94A",
  font: "'Inter Variable', Inter, system-ui, sans-serif",
  display: "'Space Grotesk Variable', 'Space Grotesk', 'Inter Variable', sans-serif",
  /** Masthead: the channel name, like a magazine nameplate. */
  masthead: "'Playfair Display Variable', 'Playfair Display', Georgia, serif",
  /** Clipping headlines and body copy on the front page. */
  serif: "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif",
  paper: "#F2ECDF",
  paperInk: "#1A1814",
  paperMuted: "#6B6256",
  mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
  tones: {
    neutral: { from: "#3D49D6", to: "#6A7BFF", glow: "rgba(100,120,255,0.55)", text: "#F2F4FA", value: "#C9D2FF" },
    good: { from: "#178A82", to: "#3FD3C1", glow: "rgba(63,211,193,0.5)", text: "#F2FFFD", value: "#7DF0DF" },
    risk: { from: "#B8323A", to: "#FF6B6B", glow: "rgba(255,90,90,0.55)", text: "#FFF4F4", value: "#FF9F95" },
  },
} as const;

export type ToneName = keyof typeof T.tones;
export const tone = (t?: string) => T.tones[(t as ToneName) ?? "neutral"] ?? T.tones.neutral;

/** Background glow colour per tone (soft blobs behind the scene). */
export const AMBIENT: Record<ToneName, [string, string]> = {
  neutral: ["rgba(110,80,240,0.22)", "rgba(40,120,220,0.16)"],
  good: ["rgba(40,200,180,0.20)", "rgba(60,110,240,0.14)"],
  risk: ["rgba(240,70,80,0.22)", "rgba(140,60,200,0.14)"],
};
