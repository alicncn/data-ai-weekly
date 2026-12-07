const TRACKING_PARAMS = /^(utm_.*|ref|ref_src|ref_url|source|fbclid|gclid|mc_cid|mc_eid|s|sk|r|triedRedirect|publication_id|post_id|isFreemail|cmpid)$/i;

const ARXIV_RE = /arxiv\.org\/(?:abs|pdf|html)\/([0-9]{4}\.[0-9]{4,5}|[a-z\-]+(?:\.[A-Z]{2})?\/[0-9]{7})(?:v[0-9]+)?(?:\.pdf)?/i;
const HF_PAPER_RE = /huggingface\.co\/papers\/([0-9]{4}\.[0-9]{4,5})/i;
const ALPHAXIV_RE = /alphaxiv\.org\/(?:abs|overview)\/([0-9]{4}\.[0-9]{4,5})/i;

/** Same URL without tracking query params (for display and linking). */
export function stripTracking(u: URL): URL {
  const out = new URL(u.toString());
  for (const k of [...out.searchParams.keys()]) if (TRACKING_PARAMS.test(k)) out.searchParams.delete(k);
  return out;
}

/** Extract an arXiv id from any arXiv / Hugging Face Papers / alphaXiv URL. */
export function arxivIdFromUrl(url: string): string | undefined {
  for (const re of [ARXIV_RE, HF_PAPER_RE, ALPHAXIV_RE]) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return undefined;
}

/**
 * Canonical form used for de-duplication: no scheme, no www, no tracking
 * params, no fragment, no trailing slash. arXiv-like URLs collapse to the paper id.
 */
export function canonicalUrl(raw: string): string {
  const arxiv = arxivIdFromUrl(raw);
  if (arxiv) return `arxiv:${arxiv}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw.trim().toLowerCase();
  }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING_PARAMS.test(k)).sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? "?" + new URLSearchParams(params).toString() : "";
  const path = u.pathname.replace(/\/+$/, "").replace(/\/index\.html?$/, "");
  return `${host}${path}${query}`;
}

export function absoluteUrl(href: string, base: string): string | undefined {
  try {
    return new URL(href, base).toString();
  } catch {
    return undefined;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
