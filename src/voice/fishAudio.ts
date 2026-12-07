import type { SpeechClip, TimedWord, TtsEngine } from "./types.js";

const API = "https://api.fish.audio";

export interface FishAudioOptions {
  apiKey: string;
  /** Voice model id (reference_id). Use resolveVoiceId to find it by title. */
  voiceId: string;
  /** TTS model header, e.g. "s3-pro". */
  model?: string;
  speed?: number;
  fetchImpl?: typeof fetch;
}

interface FishModel {
  _id: string;
  title: string;
  state: string;
}

/** Find one of your own voices by its exact title. */
export async function resolveVoiceId(apiKey: string, title: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const params = new URLSearchParams({ self: "true", title, page_size: "100" });
  const res = await fetchImpl(`${API}/model?${params}`, { headers: { authorization: `Bearer ${apiKey}` } });
  if (!res.ok) throw new Error(`Fish Audio voice lookup failed: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { items: FishModel[] };
  const matches = body.items.filter((m) => m.title.trim().toLowerCase() === title.trim().toLowerCase());
  if (!matches.length) {
    const names = body.items.map((m) => `"${m.title}"`).join(", ") || "none";
    throw new Error(`No voice titled "${title}" in your Fish Audio account (found: ${names})`);
  }
  const ready = matches.find((m) => m.state === "trained") ?? matches[0]!;
  if (ready.state !== "trained") throw new Error(`Voice "${title}" is not ready yet (state: ${ready.state})`);
  return ready._id;
}

interface TimestampEvent {
  audio_base64?: string;
  chunk_seq?: number;
  chunk_audio_offset_sec?: number;
  alignment?: { segments?: { text: string; start: number; end: number }[] } | null;
}

/**
 * Parse the SSE body of /v1/tts/stream/with-timestamp. Audio chunks are
 * concatenated in order; alignment snapshots replace earlier ones for the
 * same chunk and are shifted by the chunk's audio offset.
 */
export function parseTimestampStream(body: string): SpeechClip {
  const audio: Buffer[] = [];
  const alignments = new Map<number, { offset: number; words: TimedWord[] }>();
  for (const block of body.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") continue;
    let ev: TimestampEvent;
    try {
      ev = JSON.parse(data) as TimestampEvent;
    } catch {
      continue;
    }
    if (ev.audio_base64) audio.push(Buffer.from(ev.audio_base64, "base64"));
    const seq = ev.chunk_seq ?? 0;
    const segs = ev.alignment?.segments;
    if (segs?.length) {
      const offset = ev.chunk_audio_offset_sec ?? alignments.get(seq)?.offset ?? 0;
      alignments.set(seq, { offset, words: segs.map((s) => ({ text: s.text, start: s.start, end: s.end })) });
    } else if (ev.chunk_audio_offset_sec !== undefined && !alignments.has(seq)) {
      alignments.set(seq, { offset: ev.chunk_audio_offset_sec, words: [] });
    }
  }
  const words = [...alignments.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, { offset, words }]) => words.map((w) => ({ text: w.text.trim(), start: w.start + offset, end: w.end + offset })))
    .filter((w) => w.text);
  return { audio: Buffer.concat(audio), words };
}

export class FishAudio implements TtsEngine {
  readonly name = "fish-audio";
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: FishAudioOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async synthesize(text: string): Promise<SpeechClip> {
    const body = {
      text,
      reference_id: this.opts.voiceId,
      format: "mp3",
      mp3_bitrate: 192,
      normalize: true,
      language: "en",
      latency: "normal",
      prosody: { speed: this.opts.speed ?? 1, normalize_loudness: true },
    };
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await this.fetchImpl(`${API}/v1/tts/stream/with-timestamp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.opts.apiKey}`,
          "content-type": "application/json",
          model: this.opts.model ?? "s3-pro",
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const clip = parseTimestampStream(await res.text());
        if (!clip.audio.length) throw new Error("Fish Audio returned no audio");
        return clip;
      }
      const msg = `Fish Audio TTS failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`;
      // 503 = high load; retry. Anything else (auth, payment) will not fix itself.
      if (res.status !== 503 && res.status !== 429) throw new Error(msg);
      lastErr = new Error(msg);
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
    throw lastErr;
  }
}
