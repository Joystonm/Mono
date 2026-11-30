import { defineTool } from "eve/tools";
import { z } from "zod";
import { fetchPage } from "../lib/http";
import { patternKey } from "../lib/verify";

/**
 * Crawls a company website for the pages that usually carry people and
 * contact details, and returns them with the addresses found on each page.
 */

const PAGE_HINTS = [
  "about", "team", "leadership", "people", "management", "executive", "our-story",
  "company", "contact", "careers", "jobs", "join", "press", "news", "media",
  "blog", "newsroom", "customers", "partners", "board", "founders", "staff",
  "who-we-are", "culture", "directory", "employees", "handbook",
];

function scoreLink(url: string, text: string): number {
  const haystack = `${url} ${text}`.toLowerCase();
  let score = 0;
  for (const hint of PAGE_HINTS) {
    if (haystack.includes(hint)) score += 3;
  }
  if (/\/(about|company|team|people|contact|careers|jobs|press|blog|news)\b/.test(url.toLowerCase())) score += 2;
  return score;
}

/** Lines that contain an address are usually the person's name and title too. */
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

export default defineTool({
  description:
    "Crawl a company website: read the homepage, follow the links that usually hold people and contact details (about, team, leadership, contact, careers, press), and report the pages, the email addresses on them and the lines of text that mention those addresses.",
  inputSchema: z.object({
    website: z.string().min(3).describe("Company website or homepage URL"),
    maxPages: z.number().int().min(1).max(25).optional().describe("How many pages to read (default 10)"),
  }),
  async execute({ website, maxPages }) {
    const home = await fetchPage(website);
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
      if (targets.length >= (maxPages ?? 10) - 1) break;
      if (seen.has(candidate.url)) continue;
      seen.add(candidate.url);
      targets.push({ url: candidate.url, text: candidate.text });
    }

    const pages: {
      url: string;
      title: string;
      status: number;
      excerpt: string;
      emails: string[];
      contactLines: string[];
    }[] = [];

    const homeEmails = home.emails;
    pages.push({
      url: home.finalUrl,
      title: home.title,
      status: home.status,
      excerpt: home.text.slice(0, 1200),
      emails: homeEmails,
      contactLines: contactLines(home.text, homeEmails),
    });

    const batchSize = 3;
    for (let i = 0; i < targets.length; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      const fetched = await Promise.all(
        batch.map(async (target) => {
          try {
            return await fetchPage(target.url);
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
          excerpt: page.text.slice(0, 1200),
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
      homepage: { url: home.finalUrl, title: home.title, excerpt: home.text.slice(0, 800) },
      pagesRead: pages.length,
      pages: pages.map((page) => ({
        url: page.url,
        title: page.title,
        status: page.status,
        excerpt: page.excerpt,
        emails: page.emails,
        contactLines: page.contactLines,
      })),
      emails: allEmails,
      emailPatterns: [...patternCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([pattern, count]) => ({ pattern, count })),
    };
  },
});
