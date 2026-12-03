import { fetchPage } from "./http";
import { patternKey } from "./verify";

/**
 * The company crawl.
 *
 * Reads the homepage, follows the links that usually hold people and
 * contact details, and reports what each page said — including the lines of
 * text that mention an address, which is usually where the name and the
 * title are too.
 */

const PAGE_HINTS = [
  "about", "team", "leadership", "people", "management", "executive", "our-story",
  "company", "contact", "careers", "jobs", "join", "press", "news", "media",
  "blog", "newsroom", "customers", "partners", "board", "founders", "staff",
  "who-we-are", "culture", "directory", "employees", "handbook",
];

/** How many characters of a page's text the crawl keeps. */
const CRAWL_CHARS = 1400;

/**
 * How long a crawl may take.
 *
 * A crawl is one tool call, and a tool call is one step of a specialist's
 * budget: it reads the homepage and then the pages behind it, in batches, and
 * a slow site can spend a minute in there. Left unbounded it eats the window
 * in which the specialist is supposed to *answer*, and the stage ends with
 * nothing written down. So the crawl keeps to half a minute and whatever it
 * has read by then is what the specialist gets.
 */
const CRAWL_BUDGET_MS = 30_000;

/** How long a single page may take inside a crawl. */
const CRAWL_PAGE_TIMEOUT_MS = 12_000;

export interface CrawledPage {
  url: string;
  title: string;
  status: number;
  excerpt: string;
  emails: string[];
  contactLines: string[];
}

export interface CrawlResult {
  domain: string;
  homepage: { url: string; title: string; excerpt: string };
  pagesRead: number;
  pages: CrawledPage[];
  emails: string[];
  emailPatterns: { pattern: string; count: number }[];
}

function scoreLink(url: string, text: string): number {
  const haystack = `${url} ${text}`.toLowerCase();
  let score = 0;
  for (const hint of PAGE_HINTS) {
    if (haystack.includes(hint)) score += 3;
  }
  if (/\/(about|company|team|people|contact|careers|jobs|press|blog|news)\b/.test(url.toLowerCase())) {
    score += 2;
  }
  return score;
}

/** The lines that mention an address usually carry the name and title too. */
function contactLines(text: string, emails: string[]): string[] {
  if (emails.length === 0) return [];
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const hits: string[] = [];
  for (const line of lines) {
    if (emails.some((email) => line.toLowerCase().includes(email.toLowerCase()))) {
      hits.push(line.slice(0, 300));
    }
    if (hits.length >= 40) break;
  }
  return hits;
}

export async function crawlCompany(
  website: string,
  maxPages = 8,
  signal?: AbortSignal,
): Promise<CrawlResult> {
  const startedAt = Date.now();
  const outOfTime = () => Date.now() - startedAt > CRAWL_BUDGET_MS;

  const home = await fetchPage(website, { signal, timeoutMs: CRAWL_PAGE_TIMEOUT_MS });
  const baseDomain = new URL(home.finalUrl).hostname.replace(/^www\./, "");

  const candidates = home.links
    .filter((link) => {
      try {
        const host = new URL(link.url).hostname.replace(/^www\./, "");
        return host === baseDomain || host.endsWith(`.${baseDomain}`);
      } catch {
        return false;
      }
    })
    .map((link) => ({ ...link, score: scoreLink(link.url, link.text) }))
    .filter((link) => link.score > 0)
    .sort((a, b) => b.score - a.score);

  const seen = new Set<string>([home.finalUrl]);
  const targets: { url: string; text: string }[] = [];
  for (const candidate of candidates) {
    if (targets.length >= Math.max(1, maxPages) - 1) break;
    if (seen.has(candidate.url)) continue;
    seen.add(candidate.url);
    targets.push({ url: candidate.url, text: candidate.text });
  }

  const pages: CrawledPage[] = [
    {
      url: home.finalUrl,
      title: home.title,
      status: home.status,
      excerpt: home.text.slice(0, CRAWL_CHARS),
      emails: home.emails,
      contactLines: contactLines(home.text, home.emails),
    },
  ];

  const batchSize = 3;
  for (let index = 0; index < targets.length; index += batchSize) {
    if (signal?.aborted || outOfTime()) break;
    const batch = targets.slice(index, index + batchSize);
    const fetched = await Promise.all(
      batch.map(async (target) => {
        try {
          return await fetchPage(target.url, { signal, timeoutMs: CRAWL_PAGE_TIMEOUT_MS });
        } catch {
          return null;
        }
      }),
    );
    for (const page of fetched) {
      if (!page) continue;
      pages.push({
        url: page.finalUrl,
        title: page.title,
        status: page.status,
        excerpt: page.text.slice(0, CRAWL_CHARS),
        emails: page.emails,
        contactLines: contactLines(page.text, page.emails),
      });
    }
  }

  const allEmails = [...new Set(pages.flatMap((page) => page.emails))];
  const patternCounts = new Map<string, number>();
  for (const email of allEmails) {
    const key = patternKey(email.split("@")[0] ?? "");
    patternCounts.set(key, (patternCounts.get(key) ?? 0) + 1);
  }

  return {
    domain: baseDomain,
    homepage: { url: home.finalUrl, title: home.title, excerpt: home.text.slice(0, 900) },
    pagesRead: pages.length,
    pages,
    emails: allEmails,
    emailPatterns: [...patternCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([pattern, count]) => ({ pattern, count })),
  };
}
