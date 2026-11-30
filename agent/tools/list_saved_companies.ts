import { defineTool } from "eve/tools";
import { z } from "zod";
import { listCompanies } from "../lib/store";

export default defineTool({
  description:
    "List the companies Mono has already researched, with their contact counts and top points of contact. Use it to revisit a saved company's contact directory instead of researching it again.",
  inputSchema: z.object({
    includeContacts: z.boolean().optional().describe("Include each company's contacts (default true)"),
  }),
  async execute({ includeContacts }) {
    const records = listCompanies();
    return {
      count: records.length,
      companies: records.map((record) => ({
        id: record.company.id,
        name: record.company.name,
        domain: record.company.domain,
        website: record.company.website,
        industry: record.company.industry,
        employeeCount: record.company.employeeCount,
        contactCount: record.contacts.length,
        pocCount: record.contacts.filter((contact) => contact.pocRelevant).length,
        updatedAt: record.company.updatedAt,
        jobTitle: record.company.jobProfile?.title,
        contacts: includeContacts === false ? undefined : record.contacts,
      })),
    };
  },
});
