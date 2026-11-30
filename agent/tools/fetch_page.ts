import { defineTool } from "eve/tools";
import { z } from "zod";
import { fetchPage } from "../lib/http";

export default defineTool({
  description:
    "Fetch a public web page and return its readable text, outbound links and every email address found on the page. Use it to read job listings, team and leadership pages, press releases, contact pages and company blogs.",
  inputSchema: z.object({
    url: z.string().min(1).describe("Absolute http(s) URL to read"),
    maxChars: z
      .number()
      .int()
      .min(500)
      .max(200_000)
      .optional()
      .describe("Maximum characters of page text to return (default 20000)"),
  }),
  async execute({ url, maxChars }) {
    const page = await fetchPage(url, { maxChars });
    return {
      url: page.url,
      finalUrl: page.finalUrl,
      status: page.status,
      title: page.title,
      text: page.text.slice(0, maxChars ?? 20_000),
      emails: page.emails,
      links: page.links.slice(0, 80),
      truncated: page.truncated,
    };
  },
});
