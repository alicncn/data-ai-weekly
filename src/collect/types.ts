import type { Http } from "../lib/http.js";
import type { Window } from "../lib/dates.js";
import type { Signals, SourceConfig } from "../lib/schema.js";

/** What a fetcher returns before normalization. */
export interface RawItem {
  url: string;
  title: string;
  summary?: string;
  authors?: string[];
  publishedAt?: Date;
  arxivId?: string;
  signals?: Signals;
}

export interface FetchContext {
  http: Http;
  window: Window;
  log: (msg: string) => void;
}

export type Fetcher = (source: SourceConfig, ctx: FetchContext) => Promise<RawItem[]>;
