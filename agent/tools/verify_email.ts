import { defineTool } from "eve/tools";
import { z } from "zod";
import { patternKey, verifyEmail } from "../lib/verify";

/**
 * Verifies discovered addresses against real signals: mail routing (MX),
 * public Gravatar and GitHub accounts, and whether the address was actually
 * observed on a public page.
 */
export default defineTool({
  description:
    "Verify email addresses. Combines mail routing (MX) records, Gravatar and GitHub account checks, the domain's own address pattern, and whether the address was seen verbatim on a public page. Returns a status (verified / likely / unverified / invalid / role) and a confidence score for each address.",
  inputSchema: z.object({
    emails: z.array(z.string().min(3)).min(1).max(80).describe("Addresses to verify"),
    companyDomain: z.string().optional().describe("The company's own domain"),
    observed: z
      .array(z.string())
      .optional()
      .describe("Addresses that were read verbatim off a public page"),
  }),
  async execute({ emails, companyDomain, observed }) {
    const observedSet = new Set((observed ?? []).map((email) => email.trim().toLowerCase()));
    const observedPatterns = new Set(
      [...observedSet].map((email) => patternKey(email.split("@")[0] ?? "")),
    );

    const results = [];
    for (const email of emails) {
      const normalized = email.trim().toLowerCase();
      const local = normalized.split("@")[0] ?? "";
      const result = await verifyEmail({
        email: normalized,
        companyDomain,
        observedOnPublicPage: observedSet.has(normalized),
        patternConfirmed: observedPatterns.has(patternKey(local)),
      });
      results.push(result);
    }

    const counts = results.reduce<Record<string, number>>((acc, result) => {
      acc[result.status] = (acc[result.status] ?? 0) + 1;
      return acc;
    }, {});

    return { results, summary: counts, checked: results.length };
  },
});
