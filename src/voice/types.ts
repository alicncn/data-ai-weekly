/** A word with its time in seconds, relative to the start of its audio clip. */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

export interface SpeechClip {
  audio: Buffer;
  /** Word timings when the engine provides them. */
  words: TimedWord[];
}

/** Pluggable text-to-speech engine. */
export interface TtsEngine {
  readonly name: string;
  synthesize(text: string): Promise<SpeechClip>;
}
