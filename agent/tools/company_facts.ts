import { defineTool } from "eve/tools";
import { z } from "zod";
import { secSearch, wikipediaExtract, wikipediaSearch } from "../lib/search";

export default defineTool({
  description:
    "Look a company up in Wikipedia and in SEC public filings. Returns a short company description, industry facts, funding history and links to source documents. Use it to ground the company profile in citable sources instead of guesses.",
  inputSchema: z.object({
    name: z.string().min(2).describe("Company name"),
    domain: z.string().optional().describe("Company domain, used for filing lookups"),
  }),
  async execute({ name, domain }) {
    const hits = await wikipediaSearch(name, 3);
    const extract = hits.length ? await wikipediaExtract(hits[0]!.title) : "";
    const filings = domain ? await secSearch(domain, 3) : [];

    return {
      name,
      wikipedia: hits,
      extract: extract.slice(0, 4000),
      filings,
    };
  },
});
