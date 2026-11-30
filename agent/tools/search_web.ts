import { defineTool } from "eve/tools";
import { z } from "zod";
import { searchWeb } from "../lib/search";

export default defineTool({
  description:
    "Search the public web for pages, people and company information. Returns titles, URLs and snippets. Use it to find company sites, hiring managers, recruiters, press coverage and publicly listed contact addresses.",
  inputSchema: z.object({
    query: z.string().min(2).describe("Natural-language search query"),
    limit: z.number().int().min(1).max(20).optional().describe("Maximum results (default 8)"),
  }),
  async execute({ query, limit }) {
    const outcome = await searchWeb(query, limit ?? 8);
    return {
      provider: outcome.provider,
      query: outcome.query,
      results: outcome.results,
      note: outcome.note,
    };
  },
});
