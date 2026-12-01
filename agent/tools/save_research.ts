import { defineTool } from "eve/tools";
import { z } from "zod";
import type { CompanyProfile, Contact } from "../../packages/mono-core/src/types";
import {
  companyIdFor,
  contactId,
  mergeContacts,
  readCompany,
  readRun,
  saveCompany,
  updateRun,
} from "../lib/store";
import {
  isConfigured,
  readCompanyRecord,
  readRunOwner,
  updateRunRow,
  upsertResearch,
} from "../lib/supabase";

/**
 * Persists a finished research run.
 *
 * This is the only tool that writes to Mono's store, which keeps the
 * dashboard's view of the world consistent: whatever the agent reports on
 * screen is exactly what was written to disk.
 */

const contactSchema = z.object({
  name: z.string().min(1).describe("Full name of the person"),
  email: z.string().min(3).describe("Work email address"),
  title: z.string().optional().describe("Job title"),
  department: z.string().optional().describe("Department or team"),
  location: z.string().optional().describe("Location"),
  linkedin: z.string().optional().describe("Public profile URL"),
  sourceUrl: z.string().optional().describe("Public page the address was found on"),
  sourceNote: z.string().optional().describe("How the address was obtained"),
  verification: z
    .enum(["verified", "likely", "unverified", "invalid", "role"])
    .optional()
    .describe("Status from the verify_email tool"),
  confidence: z.number().min(0).max(1).optional().describe("Confidence 0-1"),
  signals: z.array(z.string()).optional().describe("Which verification signals fired"),
  pocRelevant: z.boolean().optional().describe("Is this a point of contact for the analysed job"),
  relevanceScore: z.number().min(0).max(100).optional().describe("POC relevance 0-100"),
  relevanceReason: z.string().optional().describe("Why this person is or is not relevant"),
});

export default defineTool({
  description:
    "Save a completed research run: the company profile, the analysed job, the discovered contacts and their verification and relevance scores. Call this exactly once at the end of a research run — it is what makes the results appear in the Mono dashboard.",
  inputSchema: z.object({
    runId: z.string().min(1).describe("The run id given in the research request"),
    company: z.object({
      name: z.string().min(1).describe("Company name"),
      website: z.string().min(3).describe("Company website"),
      domain: z.string().min(3).describe("Company domain, e.g. acme.com"),
      description: z.string().optional().describe("What the company does"),
      industry: z.string().optional().describe("Industry"),
      employeeCount: z.string().optional().describe("Employee count or band"),
      headquarters: z.string().optional().describe("Headquarters location"),
      founded: z.string().optional().describe("Year founded"),
      funding: z.string().optional().describe("Funding stage or total raised"),
      products: z.array(z.string()).optional().describe("Main products"),
      techStack: z.array(z.string()).optional().describe("Technologies the company uses"),
      hiringTeam: z.array(z.string()).optional().describe("Who is hiring, as named on the site"),
      news: z
        .array(z.object({ title: z.string(), url: z.string(), date: z.string().optional() }))
        .optional()
        .describe("Recent news items with links"),
      summary: z.string().optional().describe("Short analyst summary of the company"),
      sources: z
        .array(z.object({ label: z.string(), url: z.string() }))
        .min(1)
        .describe("Every source used, with its URL"),
    }),
    job: z
      .object({
        title: z.string().min(1).describe("Role title"),
        seniority: z.string().optional().describe("Seniority, e.g. Senior, Staff, Lead"),
        department: z.string().optional().describe("Department"),
        location: z.string().optional().describe("Location"),
        remote: z.boolean().optional().describe("Is the role remote"),
        employmentType: z.string().optional().describe("Full-time, contract..."),
        responsibilities: z.array(z.string()).default([]).describe("Main responsibilities"),
        requirements: z.array(z.string()).default([]).describe("Required qualifications"),
        skills: z.array(z.string()).default([]).describe("Skills and technologies named"),
        keywords: z.array(z.string()).default([]).describe("Keywords used for matching contacts"),
        hiringSignals: z.array(z.string()).optional().describe("Signals about who is hiring"),
        summary: z.string().optional().describe("Short summary of the role"),
        sourceUrl: z.string().describe("Job listing URL"),
      })
      .optional(),
    contacts: z.array(contactSchema).max(300).default([]).describe("Discovered contacts"),
    status: z.enum(["completed", "failed"]).optional().describe("Outcome of the run"),
    error: z.string().optional().describe("Why the run failed, if it did"),
  }),
  async execute(input) {
    const companyId = companyIdFor(input.company.domain);
    const now = new Date().toISOString();

    /*
     * Ownership is resolved, never guessed: the database knows which account
     * a run belongs to, and the run file is the fallback when there is no
     * database to ask.
     */
    const ownerId = isConfigured()
      ? ((await readRunOwner(input.runId)) ?? readRun(input.runId)?.userId ?? null)
      : (readRun(input.runId)?.userId ?? null);

    const onDisk = readCompany(companyId, ownerId);
    const inDatabase = ownerId ? await readCompanyRecord(ownerId, companyId) : null;
    const existing = onDisk ?? inDatabase;

    const contacts: Contact[] = input.contacts.map((contact) => ({
      id: contactId(companyId, contact.email),
      companyId,
      name: contact.name,
      title: contact.title,
      email: contact.email.trim().toLowerCase(),
      department: contact.department,
      location: contact.location,
      linkedin: contact.linkedin,
      sourceUrl: contact.sourceUrl,
      sourceNote: contact.sourceNote,
      verification: contact.verification ?? "unverified",
      confidence: contact.confidence ?? 0.2,
      signals: contact.signals ?? [],
      pocRelevant: contact.pocRelevant ?? false,
      relevanceScore: contact.relevanceScore,
      relevanceReason: contact.relevanceReason,
      discoveredAt: now,
    }));

    const company: CompanyProfile = {
      id: companyId,
      name: input.company.name,
      website: input.company.website,
      domain: input.company.domain,
      description: input.company.description,
      industry: input.company.industry,
      employeeCount: input.company.employeeCount,
      headquarters: input.company.headquarters,
      founded: input.company.founded,
      funding: input.company.funding,
      products: input.company.products,
      techStack: input.company.techStack,
      hiringTeam: input.company.hiringTeam,
      news: input.company.news,
      jobProfile: input.job
        ? {
            title: input.job.title,
            seniority: input.job.seniority,
            department: input.job.department,
            location: input.job.location,
            remote: input.job.remote,
            employmentType: input.job.employmentType,
            responsibilities: input.job.responsibilities,
            requirements: input.job.requirements,
            skills: input.job.skills,
            keywords: input.job.keywords,
            hiringSignals: input.job.hiringSignals,
            summary: input.job.summary,
            sourceUrl: input.job.sourceUrl,
          }
        : existing?.company.jobProfile,
      summary: input.company.summary ?? existing?.company.summary,
      sources: input.company.sources,
      createdAt: existing?.company.createdAt ?? now,
      updatedAt: now,
    };

    const merged = mergeContacts(
      [...(inDatabase?.contacts ?? []), ...(onDisk?.contacts ?? [])],
      contacts,
    );
    saveCompany(company, merged, ownerId);

    const run = updateRun(input.runId, {
      status: input.status ?? "completed",
      companyId,
      companyName: company.name,
      error: input.error,
      step: { label: "Research saved", note: `${merged.length} contacts for ${company.name}` },
    });

    /*
     * The same result, in Postgres. A failed mirror must not cost the
     * research — the file store already holds it — so the error is reported
     * rather than thrown.
     */
    let mirrored = false;
    if (ownerId) {
      try {
        await upsertResearch({ userId: ownerId, company, contacts: merged });
        await updateRunRow(
          ownerId,
          input.runId,
          {
            status: input.status ?? "completed",
            companyId,
            companyName: company.name,
            error: input.error ?? null,
          },
          { label: "Research saved", note: `${merged.length} contacts for ${company.name}`, at: now },
        );
        mirrored = true;
      } catch (cause) {
        console.error(
          `[mono] could not mirror run ${input.runId} into Postgres:`,
          cause instanceof Error ? cause.message : cause,
        );
      }
    }

    return {
      ok: true,
      companyId,
      companyName: company.name,
      contactsSaved: merged.length,
      newContacts: contacts.length,
      runId: input.runId,
      runStatus: run?.status ?? "completed",
      savedCompanyCount: 1,
      savedTo: mirrored ? "database" : "files",
    };
  },
});
