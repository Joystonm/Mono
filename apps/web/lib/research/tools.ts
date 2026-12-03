import { tool } from "ai";
import { z } from "zod";
import { crawlCompany } from "./crawl";
import { fetchPage } from "./http";
import { githubAddresses } from "./github";
import { secSearch, searchWeb, wikipediaExtract, wikipediaSearch } from "./search";
import { verifyEmail } from "./verify";

/**
 * The tools Mono's specialists use.
 *
 * Every one of them touches the real web: pages are fetched, addresses are
 * read off them, domains are checked for mail exchangers, and search results
 * come back from a live provider. Nothing here returns invented data.
 *
 * The results are trimmed before they reach the model — a research run reads
 * a lot of pages, and the whole point of a 200k context window is not to
 * spend it on boilerplate.
 */

/**
 * How much of a page the model sees by default.
 *
 * A research conversation grows fast: every page read is carried into the
 * next call, and the scout reads dozens. Keeping each page short is what
 * keeps the stage inside its budget — the model can always ask for more with
 * `maxChars` when a page really matters.
 */
const PAGE_CHARS = 2500;

/**
 * A signal that stops a tool when the stage is cancelled, or when the tool's
 * own time is up — whichever comes first.
 *
 * A tool that runs long does not only cost the stage time: it eats the window
 * in which the specialist is supposed to write its answer, and the stage ends
 * with nothing written down. So every tool that talks to more than one
 * service keeps to a time of its own.
 */
function boundedSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export const fetchPageTool = tool({
  description:
    "Fetch a web page and return its readable text, its links and every email address on it. Use it for a job listing, a team page, a press release or any page a search turned up.",
  inputSchema: z.object({
    url: z.string().min(4).describe("The full http(s) URL of the page"),
    maxChars: z.number().int().min(500).max(20000).optional().describe("How much text to return (default 2500)"),
  }),
  async execute({ url, maxChars }, { abortSignal }) {
    const page = await fetchPage(url, { maxChars: 40000, signal: abortSignal });
    return {
      url: page.finalUrl,
      title: page.title,
      status: page.status,
      text: page.text.slice(0, maxChars ?? PAGE_CHARS),
      truncated: page.truncated,
      links: page.links.slice(0, 40).map((link) => link.text || link.url),
      emails: page.emails,
    };
  },
});

export const searchWebTool = tool({
  description:
    "Search the web. Use it to find pages Mono cannot reach by guessing a URL: a team page, a press release, a person's profile, a job listing on an aggregator.",
  inputSchema: z.object({
    query: z.string().min(2).describe("The search query. Use site:domain to restrict it to one site"),
    limit: z.number().int().min(1).max(20).optional().describe("How many results to return (default 8)"),
  }),
  async execute({ query, limit }, { abortSignal }) {
    const outcome = await searchWeb(query, limit ?? 8, abortSignal);
    return {
      provider: outcome.provider,
      note: outcome.note,
      results: outcome.results.map((result) => ({
        title: result.title,
        url: result.url,
        snippet: result.snippet,
      })),
    };
  },
});

export const crawlCompanyTool = tool({
  description:
    "Crawl a company website: read the homepage, follow the links that usually hold people and contact details (about, team, leadership, contact, careers, press), and report the pages, the email addresses on them and the lines of text that mention those addresses.",
  inputSchema: z.object({
    website: z.string().min(3).describe("Company website or homepage URL"),
    maxPages: z.number().int().min(1).max(20).optional().describe("How many pages to read (default 8)"),
  }),
  async execute({ website, maxPages }, { abortSignal }) {
    const result = await crawlCompany(website, maxPages ?? 8, abortSignal);
    return {
      domain: result.domain,
      homepage: result.homepage,
      pagesRead: result.pagesRead,
      pages: result.pages.map((page) => ({
        url: page.url,
        title: page.title,
        status: page.status,
        excerpt: page.excerpt,
        emails: page.emails,
        contactLines: page.contactLines,
      })),
      emails: result.emails,
      emailPatterns: result.emailPatterns,
    };
  },
});

export const githubAddressesTool = tool({
  description:
    "Find public GitHub addresses at the company's domain: the addresses that appear as commit authors, committers or co-author trailers, each with the person's name and the public commit page it was read from. Company sites often list names and titles but publish no address at all — a developer's address is usually in the commit metadata instead. Use it after the company pages have given you names to work with.",
  inputSchema: z.object({
    domain: z.string().min(3).describe("The company's own domain, e.g. acme.com"),
    companyName: z.string().optional().describe("The company name, used to find its GitHub organisation"),
    limit: z.number().int().min(1).max(50).optional().describe("How many addresses to return (default 25)"),
  }),
  async execute({ domain, companyName, limit }, { abortSignal }) {
    const outcome = await githubAddresses({
      domain,
      companyName,
      limit,
      // The commit search usually answers in one call; the fallback through
      // the company's own repositories is a dozen, and it must not eat the
      // stage's answer window.
      signal: boundedSignal(abortSignal, 45_000),
    });
    return {
      domain: domain.toLowerCase().replace(/^www\./, ""),
      addresses: outcome.addresses,
      repos: outcome.repos,
      note: outcome.note,
    };
  },
});

export const companyFactsTool = tool({
  description:
    "Look up a company's structured facts in Wikipedia and the US SEC full-text archive: description, industry, employee count, headquarters, founding year, funding.",
  inputSchema: z.object({
    company: z.string().min(2).describe("The company name, e.g. 'Acme Corp'"),
  }),
  async execute({ company }, { abortSignal }) {
    // Wikipedia rate-limits hard, and the SEC archive answers slowly. The
    // lookup is worth a moment, not a minute of the stage's answer window.
    const signal = boundedSignal(abortSignal, 25_000);

    const hits = await wikipediaSearch(company, 3, signal);
    const facts: Record<string, unknown> = { company, wikipedia: hits };

    if (hits.length > 0) {
      const extract = await wikipediaExtract(hits[0]!.title, signal);
      if (extract) facts.summary = extract.slice(0, 3000);
    }

    try {
      const filings = await secSearch(company, 3, signal);
      if (filings.length > 0) facts.secFilings = filings;
    } catch {
      // The SEC archive rate-limits aggressively; its absence is not an error.
    }

    return facts;
  },
});

export const verifyEmailTool = tool({
  description:
    "Check an email address: syntax, whether the domain accepts mail, whether the address appears on a public profile, and whether it follows a pattern the domain is known to use. Always run this on an address before reporting it.",
  inputSchema: z.object({
    email: z.string().min(3).describe("The address to verify"),
    companyDomain: z.string().optional().describe("The company's own domain, e.g. acme.com"),
    observedOnPublicPage: z
      .boolean()
      .optional()
      .describe("True when the address was read verbatim off a public page"),
    patternConfirmed: z
      .boolean()
      .optional()
      .describe("True when the address follows a pattern already seen on this domain"),
  }),
  async execute(input, { abortSignal }) {
    const result = await verifyEmail(
      {
        email: input.email,
        companyDomain: input.companyDomain,
        observedOnPublicPage: input.observedOnPublicPage,
        patternConfirmed: input.patternConfirmed,
      },
      abortSignal,
    );
    return {
      email: result.email,
      status: result.status,
      confidence: result.confidence,
      signals: result.signals,
      mailHosts: result.mailHosts,
      notes: result.notes,
      isRoleAddress: result.isRoleAddress,
    };
  },
});

/** Every tool, by name. */
export const researchTools = {
  fetch_page: fetchPageTool,
  search_web: searchWebTool,
  crawl_company: crawlCompanyTool,
  company_facts: companyFactsTool,
  github_addresses: githubAddressesTool,
  verify_email: verifyEmailTool,
};
