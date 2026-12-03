import type { SearchResult } from "@mono/types";
import { BOT_USER_AGENT, USER_AGENT, decodeEntities, htmlToText, normalizeUrl, withTimeout } from "./http";

/**
 * Web search with graceful degradation.
 *
 * Mono prefers a hosted search API when the operator has a key (Tavily, Exa,
 * Brave), and otherwise falls back to DuckDuckGo's keyless HTML endpoint.
 * Whatever happens, the research always has *some* way to find a page — and
 * the site crawler is a first-class research path, not a fallback.
 */

export type SearchProviderName = "tavily" | "exa" | "brave" | "bing" | "duckduckgo" | "none";

export interface SearchOutcome {
  provider: SearchProviderName;
  query: string;
  results: SearchResult[];
  note?: string;
}

function env(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : undefined;
}

/**
 * How long a search provider may take.
 *
 * Every provider gets the same budget: a search that hangs must not hold the
 * research stage open, because the stage's budget is the whole run's budget.
 */
const SEARCH_TIMEOUT_MS = 12_000;

async function tavily(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SearchResult[] | null> {
  const key = env("TAVILY_API_KEY");
  if (!key) return null;
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
    body: JSON.stringify({
      api_key: key,
      query,
      max_results: Math.min(limit, 20),
      search_depth: "advanced",
      include_answer: false,
      include_raw_content: false,
    }),
  });
  if (!response.ok) throw new Error(`Tavily search failed: HTTP ${response.status}`);
  const payload = (await response.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (payload.results ?? [])
    .filter((item) => Boolean(item.url))
    .map((item) => ({ title: item.title ?? item.url!, url: item.url!, snippet: item.content?.slice(0, 400) }));
}

async function exa(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SearchResult[] | null> {
  const key = env("EXA_API_KEY");
  if (!key) return null;
  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key },
    signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
    body: JSON.stringify({
      query,
      numResults: Math.min(limit, 20),
      contents: { text: { maxCharacters: 600 } },
    }),
  });
  if (!response.ok) throw new Error(`Exa search failed: HTTP ${response.status}`);
  const payload = (await response.json()) as { results?: { title?: string; url?: string; text?: string }[] };
  return (payload.results ?? [])
    .filter((item) => Boolean(item.url))
    .map((item) => ({ title: item.title ?? item.url!, url: item.url!, snippet: item.text?.slice(0, 400) }));
}

async function brave(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SearchResult[] | null> {
  const key = env("BRAVE_API_KEY");
  if (!key) return null;
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(Math.min(limit, 20)));
  const response = await fetch(url, {
    headers: { accept: "application/json", "x-subscription-token": key },
    signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
  });
  if (!response.ok) throw new Error(`Brave search failed: HTTP ${response.status}`);
  const payload = (await response.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string }[] };
  };
  return (payload.web?.results ?? [])
    .filter((item) => Boolean(item.url))
    .map((item) => ({ title: item.title ?? item.url!, url: item.url!, snippet: item.description }));
}

/**
 * Bing's public search page — a keyless provider.
 *
 * Results live in `li.b_algo` blocks and the outbound URL is base64-encoded
 * in the `u=a1…` redirect parameter, so each block is decoded individually.
 */
async function bing(query: string, limit: number, signal?: AbortSignal): Promise<SearchResult[]> {
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(Math.min(Math.max(limit, 10), 30)));

  const response = await fetch(url, {
    headers: {
      "user-agent": USER_AGENT,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
    },
    signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
  });
  if (!response.ok) throw new Error(`Bing search failed: HTTP ${response.status}`);

  const html = await response.text();
  const blocks = [...html.matchAll(/<li class="b_algo"[\s\S]*?<\/li>/g)];
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const markup = block[0];
    const href = (markup.match(/<h2>[\s\S]{0,400}?href="([^"]+)"/) ?? [])[1];
    if (!href) continue;

    const absolute = href.includes("bing.com/ck/a") ? decodeBingRedirect(href) : href;
    if (!absolute) continue;

    const normalized = normalizeUrl(absolute);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);

    const title = htmlToText((markup.match(/<h2>[\s\S]{0,400}?<a[^>]*>([\s\S]*?)<\/a>/) ?? [])[1] ?? "").trim();
    const snippet = htmlToText((markup.match(/<p[^>]*>([\s\S]{0,600}?)<\/p>/) ?? [])[1] ?? "")
      .replace(/\s+/g, " ")
      .trim();

    results.push({
      title: (title || normalized).slice(0, 200),
      url: normalized,
      snippet: snippet.slice(0, 400),
    });
    if (results.length >= limit) break;
  }

  return results;
}

/** Bing wraps outbound links in `…&u=a1<base64url>`; decode the payload. */
function decodeBingRedirect(href: string): string | null {
  const match = decodeEntities(href).match(/[?&]u=a1([A-Za-z0-9_-]+)/);
  if (!match) return null;
  try {
    const base64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const decoded = Buffer.from(padded, "base64").toString("utf8");
    return decoded.startsWith("http") ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * DuckDuckGo's keyless HTML endpoint.
 *
 * The markup shifts around, so the parser is deliberately tolerant: any anchor
 * whose class mentions "result" and whose href leaves the search page counts,
 * and the snippet is whatever block follows it.
 *
 * DuckDuckGo answers with an interstitial (HTTP 202) when it distrusts the
 * request, so the endpoint is only one of several keyless options.
 */
async function duckduckgo(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  const collect = (html: string) => {
    const anchors = /<a\b([^>]*)href=["']([^"']+)["']([^>]*)>([\s\S]{0,400}?)<\/a>/gi;
    let match: RegExpExecArray | null;
    while ((match = anchors.exec(html)) !== null) {
      const attrs = `${match[1] ?? ""} ${match[3] ?? ""}`;
      const href = decodeEntities(match[2] ?? "").trim();
      const title = htmlToText(match[4] ?? "").trim();
      if (!href || !title) continue;
      if (!/result/i.test(attrs) && !/result/i.test(title)) continue;
      if (/^(#|\/lite\/|javascript:|mailto:)/i.test(href)) continue;

      let absolute: string;
      try {
        absolute = new URL(href, "https://duckduckgo.com").toString();
      } catch {
        continue;
      }
      // DuckDuckGo wraps results in a redirect that carries the real target.
      const wrapped = absolute.match(/[?&]uddg=([^&]+)/);
      if (wrapped) {
        try {
          absolute = decodeURIComponent(wrapped[1] ?? "");
        } catch {
          /* keep the wrapper URL */
        }
      }
      const normalized = normalizeUrl(absolute);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);

      const tail = html.slice(match.index, match.index + 1600);
      const snippetMatch = tail.match(/class=["'][^"']*snippet[^"']*["'][^>]*>([\s\S]{0,500}?)</i);
      const snippet = snippetMatch ? htmlToText(snippetMatch[1] ?? "").slice(0, 400) : "";

      results.push({ title: title.slice(0, 200), url: normalized, snippet });
      if (results.length >= limit) break;
    }
  };

  const endpoints: { url: string; method: "GET" | "POST"; body?: string }[] = [
    {
      url: "https://html.duckduckgo.com/html/",
      method: "POST",
      body: new URLSearchParams({ q: query }).toString(),
    },
    {
      url: `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`,
      method: "GET",
    },
  ];

  let lastError: string | undefined;
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint.url, {
        method: endpoint.method,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "content-type": endpoint.body ? "application/x-www-form-urlencoded" : "text/plain",
          referer: "https://duckduckgo.com/",
        },
        signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
        body: endpoint.body,
      });
      const html = await response.text();
      if (response.ok && html.length > 500) {
        collect(html);
        if (results.length > 0) return results;
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  if (results.length > 0) return results;
  throw new Error(`Web search unavailable (${lastError ?? "no results"})`);
}

/**
 * Extracts a `site:example.com` restriction from a query.
 *
 * Not every provider honours the operator — Bing in particular ignores it — so
 * Mono enforces it itself: the restriction is lifted out of the query text and
 * applied as a filter over whatever the provider returns.
 */
export function parseSiteRestriction(query: string): { domain?: string; query: string } {
  const match = query.match(/\bsite:([\w.-]+\.[a-z]{2,})/i);
  if (!match) return { query };
  const domain = match[1].toLowerCase().replace(/^www\./, "");
  const scoped = query.replace(match[0], domain).replace(/\s+/g, " ").trim();
  return { domain, query: scoped };
}

function matchesSite(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

export async function searchWeb(
  query: string,
  limit = 8,
  signal?: AbortSignal,
): Promise<SearchOutcome> {
  const trimmed = query.trim();
  if (!trimmed) return { provider: "none", query, results: [] };

  const restriction = parseSiteRestriction(trimmed);
  const effectiveQuery = restriction.query || trimmed;
  // A restricted search needs a bigger pool to filter down from.
  const fetchLimit = restriction.domain ? Math.min(limit * 3, 30) : limit;

  const providers: [SearchProviderName, () => Promise<SearchResult[] | null>][] = [
    ["tavily", () => tavily(effectiveQuery, fetchLimit, signal)],
    ["exa", () => exa(effectiveQuery, fetchLimit, signal)],
    ["brave", () => brave(effectiveQuery, fetchLimit, signal)],
  ];

  for (const [name, run] of providers) {
    try {
      const results = await run();
      if (results && results.length > 0) {
        return {
          provider: name,
          query: trimmed,
          results: applyRestriction(results, restriction.domain, limit),
        };
      }
    } catch {
      /* fall through to the next provider */
    }
  }

  // Keyless providers. Bing is tried first because it is the most consistent;
  // DuckDuckGo answers with an anti-bot interstitial often enough that it
  // cannot be the only option.
  const keyless: [SearchProviderName, () => Promise<SearchResult[]>][] = [
    ["bing", () => bing(effectiveQuery, fetchLimit, signal)],
    ["duckduckgo", () => duckduckgo(effectiveQuery, fetchLimit, signal)],
  ];

  let lastError: string | undefined;
  for (const [name, run] of keyless) {
    try {
      const results = await run();
      if (results.length > 0) {
        return {
          provider: name,
          query: trimmed,
          results: applyRestriction(results, restriction.domain, limit),
        };
      }
      lastError = `${name} returned no results`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  return { provider: "none", query: trimmed, results: [], note: lastError };
}

/**
 * Applies a `site:` restriction.
 *
 * A provider that honoured the operator needs no filtering; one that ignored
 * it (Bing) is corrected here. When filtering leaves nothing, the unrestricted
 * results are kept so a research run is not silently starved — the research
 * can still judge relevance itself.
 */
function applyRestriction(
  results: SearchResult[],
  domain: string | undefined,
  limit: number,
): SearchResult[] {
  if (!domain) return results.slice(0, limit);
  const scoped = results.filter((result) => matchesSite(result.url, domain));
  return (scoped.length > 0 ? scoped : results).slice(0, limit);
}

/**
 * Wikipedia's API answers with HTTP 429 when the same client asks too often.
 * A research run walks several companies in a row, so a short backoff turns
 * most of those failures into real results.
 */
async function fetchJson(
  url: URL,
  label: string,
  attempts = 4,
  signal?: AbortSignal,
): Promise<any | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (signal?.aborted) return null;
    try {
      const response = await fetch(url, {
        headers: { "user-agent": BOT_USER_AGENT },
        signal: withTimeout(SEARCH_TIMEOUT_MS, signal),
      });
      if (response.status === 429) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      if (!response.ok) {
        console.error(`[mono] ${label} failed: HTTP ${response.status}`);
        return null;
      }
      return await response.json();
    } catch (error) {
      console.error(`[mono] ${label} failed`, error);
      return null;
    }
  }
  console.error(`[mono] ${label} failed: rate limited`);
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Wikipedia search — a free, structured source for company facts. */
export async function wikipediaSearch(
  query: string,
  limit = 3,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("list", "search");
  url.searchParams.set("srsearch", query);
  url.searchParams.set("srlimit", String(limit));
  url.searchParams.set("format", "json");

  const payload = await fetchJson(url, "wikipedia_search", 4, signal);
  const hits = payload?.query?.search ?? [];
  if (hits.length > 0) {
    return hits.map((hit: { title: string; snippet?: string }) => ({
      title: hit.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`,
      snippet: decodeEntities((hit.snippet ?? "").replace(/<[^>]+>/g, "")),
    }));
  }

  // api.php rate-limits harder than the REST search endpoint, which shares
  // the same corpus on a separate budget — try it before giving up.
  const rest = new URL("https://en.wikipedia.org/w/rest.php/v1/search/page");
  rest.searchParams.set("q", query);
  rest.searchParams.set("limit", String(limit));
  rest.searchParams.set("format", "json");
  const restPayload = await fetchJson(rest, "wikipedia_search_rest", 4, signal);
  const pages = restPayload?.pages ?? [];
  return pages.map((page: { title: string; key?: string; description?: string; excerpt?: string }) => ({
    title: page.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent((page.key ?? page.title).replace(/ /g, "_"))}`,
    snippet: decodeEntities((page.description || page.excerpt || "").replace(/<[^>]+>/g, "")),
  }));
}

/** Wikipedia extracts for a page — company description, industry, headcount. */
export async function wikipediaExtract(
  title: string,
  signal?: AbortSignal,
): Promise<string> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("prop", "extracts");
  url.searchParams.set("exintro", "1");
  url.searchParams.set("explaintext", "1");
  url.searchParams.set("titles", title);
  url.searchParams.set("format", "json");

  const payload = await fetchJson(url, "wikipedia_extract", 4, signal);
  const pages = Object.values(payload?.query?.pages ?? {}) as { extract?: string }[];
  if (pages[0]?.extract) return pages[0].extract;

  // Fall back to the REST summary endpoint, which is on a separate budget.
  const summary = new URL(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
  );
  const summaryPayload = await fetchJson(summary, "wikipedia_extract_rest", 4, signal);
  return summaryPayload?.extract ?? "";
}

/**
 * US SEC full-text search — public filings reveal funding, headcount and
 * business descriptions for American companies.
 */
export async function secSearch(
  query: string,
  limit = 5,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const url = new URL("https://efts.sec.gov/LATEST/search-index");
  url.searchParams.set("q", `"${query}"`);
  url.searchParams.set("forms", "10-K");

  const payload = await fetchJson(url, "sec_search", 2, signal);
  const hits = payload?.hits?.hits ?? [];
  return hits.slice(0, limit).map((hit: any) => ({
    title: hit._source?.display_names?.join(" ") ?? query,
    url: hit._source?.link ? `https://www.sec.gov/Archives${hit._source.link}` : "https://www.sec.gov",
    snippet: hit._source?.file_date,
  }));
}
