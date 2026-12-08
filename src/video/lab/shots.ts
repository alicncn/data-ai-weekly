/** Shots of the variety lab preview, in seconds (kept apart from the React file so the CLI can read it). */
export const SHOTS = [
  { id: "bumper", d: 3.5 },
  { id: "dots", d: 4 },
  { id: "streams", d: 4 },
  { id: "cloud", d: 7 },
  { id: "figure", d: 7 },
] as const;

export const labFrames = (fps: number) => SHOTS.reduce((s, x) => s + Math.round(x.d * fps), 0);
