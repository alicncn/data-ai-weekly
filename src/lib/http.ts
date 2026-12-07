/** Minimal HTTP abstraction so fetchers can be tested with fixtures. */
export interface Http {
  text(url: string, init?: { headers?: Record<string, string> }): Promise<string>;
  json<T = unknown>(url: string): Promise<T>;
  /** Returns the final HTTP status (following redirects), or 0 on network error. */
  status(url: string): Promise<number>;
}

export class HttpError extends Error {
  constructor(public readonly url: string, public readonly status: number) {
    super(`HTTP ${status} for ${url}`);
  }
}

const UA = "Mozilla/5.0 (compatible; data-ai-weekly/0.1; weekly digest collector)";

export interface FetchHttpOptions {
  timeoutMs?: number;
  retries?: number;
}

export function createFetchHttp(opts: FetchHttpOptions = {}): Http {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const retries = opts.retries ?? 2;

  async function get(url: string, headers: Record<string, string> = {}, method = "GET"): Promise<Response> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, {
          method,
          redirect: "follow",
          signal: AbortSignal.timeout(timeoutMs),
          headers: { "user-agent": UA, accept: "*/*", ...headers },
        });
        // Retry only on transient server errors / rate limiting.
        if ((res.status >= 500 || res.status === 429) && attempt < retries) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (attempt < retries) await sleep(1000 * 2 ** attempt);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  return {
    async text(url, init) {
      const res = await get(url, init?.headers);
      if (!res.ok) throw new HttpError(url, res.status);
      return res.text();
    },
    async json(url) {
      const res = await get(url, { accept: "application/json" });
      if (!res.ok) throw new HttpError(url, res.status);
      return (await res.json()) as never;
    },
    async status(url) {
      try {
        let res = await get(url, {}, "HEAD");
        // Many sites reject HEAD; confirm with GET before calling it broken.
        if (res.status >= 400) res = await get(url);
        await res.body?.cancel();
        return res.status;
      } catch {
        return 0;
      }
    },
  };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Run async tasks with a concurrency limit, preserving input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}
