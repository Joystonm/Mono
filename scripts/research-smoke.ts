/**
 * Smoke test for Mono's research primitives (no LLM required).
 *
 * Exercises the real fetching, crawling, searching and verification code
 * paths against the live web, so we can confirm the agents would be doing
 * genuine research rather than replaying fixtures.
 *
 *   npm run smoke
 */

import { fetchPage } from "../agent/lib/http.ts";
import { searchWeb, wikipediaExtract, wikipediaSearch } from "../agent/lib/search.ts";
import { verifyEmail, deriveCandidates, patternKey } from "../agent/lib/verify.ts";
import { resolveMailRouting } from "../agent/lib/dns.ts";

const TARGETS = [
  { name: "37signals", site: "https://basecamp.com" },
  { name: "Ghost", site: "https://ghost.org" },
];

function line(label: string, value: unknown) {
  console.log(`\n── ${label}\n${typeof value === "string" ? value : JSON.stringify(value, null, 2)}`);
}

async function main() {
  // 1. fetch a single page
  const page = await fetchPage("https://basecamp.com/about");
  line("fetch_page", {
    url: page.finalUrl,
    status: page.status,
    title: page.title,
    textLength: page.text.length,
    emails: page.emails,
    links: page.links.length,
  });

  // 2. crawl a company site for people + addresses
  for (const target of TARGETS) {
    const crawl = await import("../agent/tools/crawl_company.ts").then((m) => m.default);
    const result = await crawl.execute({ website: target.site, maxPages: 6 });
    line(`crawl_company · ${target.name}`, {
      domain: result.domain,
      pagesRead: result.pagesRead,
      pages: result.pages.map((p: { url: string; emails: string[] }) => ({
        url: p.url,
        emails: p.emails,
      })),
      emailPatterns: result.emailPatterns,
    });
  }

  // 3. keyless web search
  const search = await searchWeb("site:basecamp.com team", 5);
  line("search_web", {
    provider: search.provider,
    note: search.note,
    results: search.results.map((r) => ({ title: r.title, url: r.url })),
  });

  // 4. wikipedia
  const wiki = await wikipediaSearch("37signals", 3);
  line("wikipedia_search", wiki.map((r) => ({ title: r.title, url: r.url })));

  const extract = await wikipediaExtract("37signals");
  line("wikipedia_extract · 37signals", extract.slice(0, 400));

  // 5. mail routing
  for (const domain of ["basecamp.com", "ghost.org", "definitely-not-a-real-domain-xyzq.com"]) {
    const routing = await resolveMailRouting(domain);
    line(`mx · ${domain}`, routing);
  }

  // 6. verification of a real published address and a derived one
  const observed = await verifyEmail({
    email: "37signals@basecamp.com",
    companyDomain: "basecamp.com",
    observedOnPublicPage: true,
  });
  line("verify_email · observed", observed);

  const derived = await verifyEmail({
    email: "david.heimann@basecamp.com",
    companyDomain: "basecamp.com",
    patternConfirmed: true,
  });
  line("verify_email · derived", derived);

  const role = await verifyEmail({
    email: "jobs@basecamp.com",
    companyDomain: "basecamp.com",
    observedOnPublicPage: true,
  });
  line("verify_email · role", role);

  const bogus = await verifyEmail({
    email: "nobody@definitely-not-a-real-domain-xyzq.com",
    companyDomain: "definitely-not-a-real-domain-xyzq.com",
  });
  line("verify_email · bogus domain", bogus);

  // 7. derivation + pattern detection
  line("derive_candidates", deriveCandidates("David", "Heimann", "basecamp.com"));
  line("pattern_key", {
    "david.heimann": patternKey("david.heimann"),
    "davidheimann": patternKey("davidheimann"),
    "dheimann": patternKey("dheimann"),
  });
}

main().catch((error) => {
  console.error("FAILED", error);
  process.exit(1);
});
