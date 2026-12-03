import type { FetchedPage } from "@mono/types";

/**
 * Browser-style fetcher, used when Mono reads ordinary web pages.
 *
 * Some sites (Wikipedia, SEC, APIs) refuse requests that impersonate a
 * browser without identifying themselves, so API calls use `BOT_USER_AGENT`.
 */
export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 MonoBot/0.1 (contact-intelligence research agent)";

/**
 * Self-identifying agent for APIs and reference sites.
 *
 * The contact address is optional, but the default must NOT be a placeholder
 * domain: Wikipedia answers HTTP 429 to any request whose user agent names
 * `example.com`, which reads as an unreachable operator.
 */
const CONTACT = (process.env.MONO_CONTACT_EMAIL ?? "").trim();

export const BOT_USER_AGENT = CONTACT
  ? `MonoBot/1.0 (company contact intelligence research agent; ${CONTACT})`
  : "MonoBot/1.0 (company contact intelligence research agent)";

const MAX_CHARS = 400_000;
const DEFAULT_TIMEOUT_MS = 20_000;

/** Hosts Mono refuses to touch — keeps the research away from internal networks. */
const BLOCKED_HOST = [
  /^localhost$/i,
  /^\[?::1\]?$/,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /\.local$/i,
  /\.internal$/i,
];

export function isBlockedHost(host: string): boolean {
  return BLOCKED_HOST.some((pattern) => pattern.test(host));
}

export function normalizeUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (isBlockedHost(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&#x40;": "@",
  "&#64;": "@",
  "&#46;": ".",
  "&commat;": "@",
  "&period;": ".",
  "&middot;": "·",
  "&hellip;": "…",
  "&mdash;": "—",
  "&ndash;": "–",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&ldquo;": "“",
  "&rdquo;": "”",
};

export function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&[a-z]+;/gi, (match) => ENTITIES[match.toLowerCase()] ?? match);
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

/** Cloudflare and friends hide addresses as `data-cfemail="hex"`. */
function decodeCfEmail(html: string): string {
  return html.replace(/data-cfemail=["']([0-9a-f]+)["']/gi, (_m, hex) => {
    if (hex.length < 4) return "";
    const key = parseInt(hex.slice(0, 2), 16);
    let out = "";
    for (let i = 2; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    }
    return out;
  });
}

const IMAGE_LIKE = /\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf)$/i;

const EMAIL_PATTERN = /[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;

/**
 * Pulls every plausible email address out of a blob of HTML or text,
 * undoing the usual obfuscations (Cloudflare hex, `name [at] domain [dot] com`,
 * `name at domain dot com`, HTML entities).
 */
export function extractEmails(input: string): string[] {
  if (!input) return [];
  let text = decodeCfEmail(input);
  text = decodeEntities(text);

  // bracketed / parenthesised forms: john [at] acme [dot] com
  text = text.replace(/\[\s*@?\s*\]|\(\s*@?\s*\)/g, "@");
  text = text.replace(/\[\s*(?:dot|punkt|period|punktum)\s*\]|\(\s*(?:dot|punkt|period|punktum)\s*\)/gi, ".");
  text = text.replace(/\[\s*(?:at|at-sign|commercial-at)\s*\]|\(\s*(?:at|at-sign)\s*\)/gi, "@");
  // spaced forms: john at acme dot com
  text = text.replace(
    /([a-z0-9._%+-]+)\s+(?:at|@)\s+([a-z0-9.-]+)\s+(?:dot|punkt|period)\s+([a-z0-9.-]+)/gi,
    "$1@$2.$3",
  );
  // "john(at)acme(dot)com" without spaces
  text = text.replace(
    /([a-z0-9._%+-]+)\s*\(\s*at\s*\)\s*([a-z0-9.-]+)\s*\(\s*dot\s*\)\s*([a-z0-9.-]+)/gi,
    "$1@$2.$3",
  );

  const found = new Set<string>();
  for (const raw of text.match(EMAIL_PATTERN) ?? []) {
    const email = raw.toLowerCase().replace(/^[.]+|[.]+$/g, "");
    if (!email.includes("@")) continue;
    const domain = email.split("@")[1] ?? "";
    if (IMAGE_LIKE.test(domain)) continue;
    if (!domain.includes(".") || domain.endsWith(".")) continue;
    if (/\.(example|test|invalid|localhost)$/i.test(domain)) continue;
    found.add(email);
  }
  return [...found].slice(0, 200);
}

/** Strips markup and returns readable text. */
export function htmlToText(html: string): string {
  let text = html;
  text = text.replace(/<!--[\s\S]*?-->/g, " ");
  text = text.replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  text = text.replace(/<\/(p|div|section|article|li|tr|h[1-6]|br)\s*>/gi, "\n");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<[^>]+>/g, " ");
  text = decodeEntities(text);
  text = text.replace(/\r/g, "");
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, index, lines) => line.length > 0 || lines[index - 1]?.length)
    .join("\n");
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

/** Every outbound link on a page, resolved against the page URL. */
export function extractLinks(html: string, baseUrl: string): { url: string; text: string }[] {
  const links: { url: string; text: string }[] = [];
  const seen = new Set<string>();
  const pattern = /<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = decodeEntities(match[1] ?? "").trim();
    if (!href || href.startsWith("mailto:") || href.startsWith("javascript:")) continue;
    let absolute: string;
    try {
      absolute = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    const normalized = normalizeUrl(absolute);
    if (!normalized) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    links.push({ url: normalized, text: htmlToText(match[2] ?? "").slice(0, 160) });
    if (links.length >= 250) break;
  }
  return links;
}

export interface FetchOptions {
  timeoutMs?: number;
  maxChars?: number;
  /**
   * Cancels the request when the research stage runs out of time.
   *
   * Without it a slow page outlives the budget it was fetched under, and a
   * run that is supposed to finish in twelve minutes finishes in twenty.
   */
  signal?: AbortSignal;
}

/**
 * A signal that fires when either the request's own timeout or the caller's
 * signal fires.
 */
export function withTimeout(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([timeout, signal]) : timeout;
}

/** Downloads a page and turns it into something an agent can read. */
export async function fetchPage(rawUrl: string, options: FetchOptions = {}): Promise<FetchedPage> {
  const url = normalizeUrl(rawUrl);
  if (!url) throw new Error(`Refusing to fetch unsupported or private URL: ${rawUrl}`);

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const signal = withTimeout(timeoutMs, options.signal);

  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal,
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
      },
    });

    const contentType = response.headers.get("content-type") ?? "";
    const body = await response.text();
    const truncated = body.length > (options.maxChars ?? MAX_CHARS);
    const clipped = truncated ? body.slice(0, options.maxChars ?? MAX_CHARS) : body;

    const isHtml = /text\/html|application\/xhtml/i.test(contentType) || /<html|<body|<div/i.test(clipped.slice(0, 2000));
    const text = isHtml ? htmlToText(clipped) : clipped;
    const titleMatch = isHtml ? clipped.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i) : null;

    return {
      url,
      finalUrl: response.url || url,
      status: response.status,
      title: titleMatch ? htmlToText(titleMatch[1] ?? "").trim() : "",
      text,
      links: isHtml ? extractLinks(clipped, response.url || url) : [],
      emails: extractEmails(isHtml ? clipped : text),
      truncated,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to fetch ${url}: ${message}`);
  }
}
