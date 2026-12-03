import { generateText, type ToolSet } from "ai";
import type { CompanyProfile, Contact, JobProfile, ResearchRun } from "@mono/types";
import { purgeExpiredResearch } from "../mono/repository";
import { githubAddresses, type GitHubOutcome } from "./github";
import { extractJson } from "./json";
import { resolveModel, type ModelCandidate } from "./model";
import { COMPANY_RESEARCHER, CONTACT_SCOUT, JOB_ANALYST, JSON_ONLY, POC_RANKER } from "./prompts";
import { companyIdFor, contactId, mergeContacts, readCompanyRecord, saveCompanyRecord, updateRun } from "./store";
import { researchTools } from "./tools";
import { verifyEmail } from "./verify";

/**
 * The research pipeline.
 *
 * Four specialists run in turn — analyse the job, research the company, find
 * the people, rank the points of contact — and the result is saved. Every
 * stage reads the live web through the tools; nothing is invented and no
 * sample data is passed off as a finding.
 *
 * The pipeline is deliberately budgeted. A run that reads real pages takes
 * minutes, and a saved directory with eight cited people is worth more than
 * an unsaved run that is still looking at midnight.
 */

/**
 * How long the whole pipeline may take.
 *
 * A Netlify background function is killed at fifteen minutes, so the run has
 * to finish well inside that — the budget leaves room for the last pass
 * (GitHub, verification, the save) and for a slow network. The budget is
 * spent in shares, and every stage runs under an abort signal that actually
 * fires — a stage cut short keeps what it found instead of losing the whole
 * run.
 */
const TOTAL_BUDGET_MS = 11 * 60 * 1000;

/**
 * What each stage gets: a share of the time that is left, and a floor so a
 * stage is never cut off before it has read anything.
 *
 * The company stage gets a large floor of its own: it reads a crawl, a
 * search and a filing lookup before it has anything to say, and each of
 * those is a step that cannot be interrupted. The scout gets the next
 * largest share, because the directory is the product: the job profile is one
 * page, but finding people takes a crawl, several searches and a DNS check
 * for every address. The ranker gets a floor of its own, because ranking a
 * dozen people is one long answer, and a stage cut off half-way through a
 * sentence has nothing to show.
 *
 * The floors add up to ten minutes, which leaves room inside the fifteen
 * minutes a Netlify background function is given for the GitHub pass, the
 * verification and the write.
 */
const STAGE_SHARE = {
  job: { floorMs: 60_000, share: 0.08 },
  company: { floorMs: 150_000, share: 0.25 },
  contacts: { floorMs: 270_000, share: 0.55 },
  rank: { floorMs: 90_000, share: 0.18 },
} as const;

/** How many tool round-trips each stage may take. */
const STAGE_STEPS = {
  job: 8,
  company: 12,
  contacts: 20,
  rank: 4,
} as const;

/**
 * How much of a stage's budget is spent reading, and the rest is kept for
 * writing the answer.
 *
 * A specialist that keeps looking until its budget is gone returns nothing:
 * every step was a tool call and the answer was never written. Splitting the
 * budget means the findings are always reported, even if the reading was cut
 * short.
 */
const RESEARCH_SHARE = 0.55;

/** What the model is told when the reading is over. */
const ANSWER_NOW_INSTRUCTION =
  "Your research budget is spent. Answer now with the JSON object only, using what you have " +
  "found so far. Do not call any more tools. If you did not find something, leave it out.";

/** How many people the directory aims for. */
const CONTACT_TARGET = 12;

export interface PipelineRequest {
  runId: string;
  jobUrl: string;
  companyUrl: string;
  userId: string | null;
}

export interface PipelineOutcome {
  status: "completed" | "failed";
  companyId?: string;
  companyName?: string;
  contacts: number;
  error?: string;
}

interface StageResult {
  text: string;
  toolCalls: number;
  model: string;
  /** The stage ran out of time and was cut short. */
  cutShort?: boolean;
  /** The stage could not be run at all — the model was unreachable. */
  failed?: boolean;
  error?: string;
}

class Deadline {
  private readonly until: number;

  constructor(budgetMs: number) {
    this.until = Date.now() + budgetMs;
  }

  get expired(): boolean {
    return Date.now() >= this.until;
  }

  get remainingMs(): number {
    return Math.max(0, this.until - Date.now());
  }

  /** Seconds left, for the run log. */
  get remainingSeconds(): number {
    return Math.round(this.remainingMs / 1000);
  }
}

/** How many tool calls a stage made. */
function countToolCalls(result: {
  steps: Array<{ toolCalls?: unknown[] }>;
}): number {
  return result.steps.reduce((total, step) => total + (step.toolCalls?.length ?? 0), 0);
}

/**
 * Runs one specialist.
 *
 * The first model that answers wins; if one is unavailable or refuses the
 * request, the next candidate is tried. The result carries the number of
 * tool calls, so a stage can be checked for having actually researched
 * something rather than answered from memory.
 *
 * The stage runs under an abort signal. When the budget runs out the stage is
 * cut short and reports itself as such, so the run can carry on with what the
 * earlier stages found rather than dying with nothing.
 */
async function runSpecialist(options: {
  system: string;
  prompt: string;
  tools?: ToolSet;
  deadline: Deadline;
  candidates: ModelCandidate[];
  requireTools?: boolean;
  steps: number;
  budgetMs: number;
}): Promise<StageResult> {
  const { system, prompt, tools, deadline, candidates } = options;
  let lastError: Error | null = null;
  let lastLabel = candidates[0]?.label ?? "model";

  for (const candidate of candidates) {
    if (deadline.expired) break;

    lastLabel = candidate.label;
    const controller = new AbortController();
    const budgetMs = Math.max(1_000, options.budgetMs);
    const startedAt = Date.now();
    const timer = setTimeout(() => controller.abort(), budgetMs);

    /*
     * The time the stage actually took, as opposed to the time it was given.
     * They are not the same thing: a stage can be cut short by its budget, or
     * the process can stall and every timer in it fires late. The log says
     * which, because "cut short after 280s" alone cannot tell them apart.
     */
    const elapsed = () => Math.round((Date.now() - startedAt) / 1000);
    console.log(`[mono] ${candidate.label} started — budget ${Math.round(budgetMs / 1000)}s`);

    /*
     * A stage is bounded twice over. The abort signal tells the model and the
     * tools to stop; `bounded` gives up on the call even if the model ignores
     * it. Without the second guard a stage that spends its whole budget
     * looking rather than answering runs for minutes past its deadline, and a
     * run that has to finish inside a Netlify function's fifteen minutes
     * cannot afford that.
     */
    const bounded = async <T>(work: Promise<T>): Promise<T | null> => {
      // A late rejection from an abandoned call must not surface as an
      // unhandled error.
      work.catch(() => {});
      const left = budgetMs - (Date.now() - startedAt);
      if (left <= 0) return null;
      let guard: ReturnType<typeof setTimeout> | undefined;
      const expired = new Promise<null>((resolve) => {
        // The timer is deliberately not unref'd: it has to fire on time even
        // if nothing else is keeping the event loop busy.
        guard = setTimeout(() => resolve(null), left);
      });
      try {
        return await Promise.race([work, expired]);
      } finally {
        if (guard) clearTimeout(guard);
      }
    };

    /*
     * The model keeps reading until it is told to stop, and a stage that ends
     * on its step limit with nothing but tool calls leaves no answer to read.
     * So the stage is split in two: a research window, and an answer window.
     * When the research window closes the model is told to report what it has.
     *
     * The tools stay available — telling the model not to use them is not
     * enough, because a provider that ignores the instruction answers with a
     * tool call anyway and the request fails. The answer comes from a second
     * call that has no tools at all, further down.
     */
    const researchMs = Math.floor(budgetMs * RESEARCH_SHARE);
    const answerNow = `${system}\n\n${ANSWER_NOW_INSTRUCTION}`;

    const stopWhen = ({ steps }: { steps: Array<{ text?: string; toolCalls?: unknown[] }> }): boolean => {
      if (steps.length >= options.steps) return true;
      // The research window has closed: stop looking and let the answer be
      // written from what has been found.
      if (Date.now() - startedAt >= researchMs) return true;
      const last = steps[steps.length - 1];
      // A step with an answer and no tool calls is a finished answer.
      return Boolean(last?.text?.trim()) && (last?.toolCalls?.length ?? 0) === 0;
    };

    const prepareStep = ({ stepNumber }: { stepNumber: number }):
      | { instructions: string }
      | undefined => {
      if (!tools) return undefined;
      if (stepNumber >= options.steps) return { instructions: answerNow };
      return undefined;
    };

    try {
      let answer = await bounded(
        generateText({
          model: candidate.model,
          system,
          prompt,
          ...(tools ? { tools } : {}),
          stopWhen,
          prepareStep,
          abortSignal: controller.signal,
        }),
      );

      if (!answer) {
        console.log(
          `[mono] ${candidate.label} was cut short after ${elapsed()}s of a ${Math.round(budgetMs / 1000)}s budget — keeping what the earlier stages found`,
        );
        return { text: "", toolCalls: 0, model: candidate.label, cutShort: true };
      }

      let toolCalls = countToolCalls(answer);

      if (
        options.requireTools &&
        toolCalls === 0 &&
        !deadline.expired &&
        !controller.signal.aborted &&
        Date.now() - startedAt < researchMs
      ) {
        // The model answered without looking at anything, and there is still
        // research time left. Ask it again, with the instruction spelled out.
        const retry = await bounded(
          generateText({
            model: candidate.model,
            system,
            prompt: `${prompt}\n\nYou must use the tools before answering — the answer has to come from pages you have actually read.`,
            ...(tools ? { tools } : {}),
            stopWhen,
            prepareStep,
            abortSignal: controller.signal,
          }),
        );
        const retryCalls = retry ? countToolCalls(retry) : 0;
        if (retry && retryCalls > 0) {
          answer = retry;
          toolCalls = retryCalls;
        }
      }

      let text = answer.text;

      if (!extractJson(text) && !controller.signal.aborted) {
        /*
         * The model spent its window looking rather than answering, so what
         * came back is either empty or prose. Ask it to answer now, with what
         * it has found, and without the tools: a second research pass would
         * only run out of budget again.
         */
        const followUp = await bounded(
          generateText({
            model: candidate.model,
            system,
            messages: [
              { role: "user", content: prompt },
              ...answer.response.messages,
              {
                role: "user",
                content:
                  "Your research budget is spent. Answer now with the JSON object only, using " +
                  "what you have found. Do not call any more tools.",
              },
            ],
            abortSignal: controller.signal,
          }),
        );
        if (followUp?.text.trim()) text = followUp.text;
      }

      console.log(
        `[mono] ${candidate.label} answered in ${elapsed()}s after ${toolCalls} tool calls`,
      );

      return { text, toolCalls, model: candidate.label };
    } catch (cause) {
      if (controller.signal.aborted) {
        console.log(
          `[mono] ${candidate.label} was cut short after ${elapsed()}s of a ${Math.round(budgetMs / 1000)}s budget — keeping what the earlier stages found`,
        );
        return { text: "", toolCalls: 0, model: candidate.label, cutShort: true };
      }
      lastError = cause instanceof Error ? cause : new Error(String(cause));
      console.error(`[mono] ${candidate.label} failed after ${elapsed()}s:`, lastError.message);
    } finally {
      clearTimeout(timer);
    }
  }

  /*
   * Every candidate failed. A model endpoint that is briefly unreachable is a
   * hiccup, not the end of the run: the stages that already succeeded keep
   * their findings, and the run records what could not be done.
   */
  return {
    text: "",
    toolCalls: 0,
    model: lastLabel,
    failed: true,
    error: lastError?.message ?? "No model was available to answer the research request.",
  };
}

/**
 * What one stage may take.
 *
 * A share of what is left, so the stages that come after it still have time
 * to run: the last stage of a run is never cut off by the one before it.
 */
function stageBudget(deadline: Deadline, kind: keyof typeof STAGE_SHARE): number {
  const { floorMs, share } = STAGE_SHARE[kind];
  const remaining = deadline.remainingMs;
  if (remaining <= 0) return 0;
  return Math.max(15_000, Math.min(remaining, Math.max(floorMs, Math.floor(remaining * share))));
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/** The job profile, with the listing URL always on it. */
function toJobProfile(raw: unknown, sourceUrl: string): JobProfile {
  const data = (raw ?? {}) as Record<string, unknown>;
  return {
    title: asOptionalString(data.title) ?? "Unknown role",
    seniority: asOptionalString(data.seniority),
    department: asOptionalString(data.department),
    location: asOptionalString(data.location),
    remote: typeof data.remote === "boolean" ? data.remote : undefined,
    employmentType: asOptionalString(data.employmentType),
    company: asOptionalString(data.company),
    responsibilities: asStringArray(data.responsibilities),
    requirements: asStringArray(data.requirements),
    skills: asStringArray(data.skills),
    keywords: asStringArray(data.keywords),
    hiringSignals: asStringArray(data.hiringSignals),
    summary: asOptionalString(data.summary),
    sourceUrl,
  };
}

/** The company profile, with the website and domain always on it. */
function toCompanyProfile(raw: unknown, website: string, domain: string): CompanyProfile {
  const data = (raw ?? {}) as Record<string, unknown>;
  const news = Array.isArray(data.news)
    ? data.news
        .map((item) => {
          const entry = (item ?? {}) as Record<string, unknown>;
          const url = asOptionalString(entry.url);
          const title = asOptionalString(entry.title);
          if (!url || !title) return null;
          return { title, url, date: asOptionalString(entry.date) };
        })
        .filter((item): item is { title: string; url: string; date: string | undefined } => Boolean(item))
    : [];

  const sources = Array.isArray(data.sources)
    ? data.sources
        .map((item) => {
          const entry = (item ?? {}) as Record<string, unknown>;
          const url = asOptionalString(entry.url);
          if (!url) return null;
          return { label: asOptionalString(entry.label) ?? url, url };
        })
        .filter((item): item is { label: string; url: string } => Boolean(item))
    : [];

  return {
    id: companyIdFor(domain),
    name: asOptionalString(data.name) ?? domain,
    website: asOptionalString(data.website) ?? website,
    domain: asOptionalString(data.domain) ?? domain,
    description: asOptionalString(data.description),
    industry: asOptionalString(data.industry),
    employeeCount: asOptionalString(data.employeeCount),
    headquarters: asOptionalString(data.headquarters),
    founded: asOptionalString(data.founded),
    funding: asOptionalString(data.funding),
    products: asStringArray(data.products),
    techStack: asStringArray(data.techStack),
    hiringTeam: asStringArray(data.hiringTeam),
    news,
    summary: asOptionalString(data.summary),
    notes: asOptionalString(data.notes),
    sources: sources.length > 0 ? sources : [{ label: "Company website", url: website }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** The contacts the scout found, in the shape the directory stores. */
function toContacts(raw: unknown, companyId: string, domain: string): Contact[] {
  const data = (raw ?? {}) as Record<string, unknown>;
  const observed = new Set(asStringArray(data.observedAddresses).map((email) => email.toLowerCase()));
  const patterns = new Map<string, number>();
  if (Array.isArray(data.domainPatterns)) {
    for (const item of data.domainPatterns) {
      const entry = (item ?? {}) as Record<string, unknown>;
      const pattern = asOptionalString(entry.pattern);
      const count = typeof entry.count === "number" ? entry.count : 0;
      if (pattern && count > 0) patterns.set(pattern, count);
    }
  }

  const now = new Date().toISOString();
  const contacts: Contact[] = [];

  for (const item of Array.isArray(data.contacts) ? data.contacts : []) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const name = asOptionalString(entry.name);
    const email = asOptionalString(entry.email)?.toLowerCase();
    if (!name || !email || !email.includes("@")) continue;

    const local = email.split("@")[0] ?? "";
    const addressDomain = email.split("@")[1] ?? "";
    const patternConfirmed = addressDomain === domain && patterns.size > 0;
    const observedOnPublicPage = observed.has(email);

    contacts.push({
      id: contactId(companyId, email),
      companyId,
      name,
      title: asOptionalString(entry.title),
      email,
      department: asOptionalString(entry.department),
      location: asOptionalString(entry.location),
      linkedin: asOptionalString(entry.linkedin),
      sourceUrl: asOptionalString(entry.sourceUrl),
      sourceNote: asOptionalString(entry.sourceNote),
      verification:
        entry.verification === "verified" ||
        entry.verification === "likely" ||
        entry.verification === "unverified" ||
        entry.verification === "invalid" ||
        entry.verification === "role"
          ? entry.verification
          : "unverified",
      confidence:
        typeof entry.confidence === "number" ? Math.max(0, Math.min(1, entry.confidence)) : 0.2,
      signals: asStringArray(entry.signals),
      pocRelevant: entry.pocRelevant === true,
      relevanceScore: undefined,
      relevanceReason: asOptionalString(entry.relevanceReason),
      discoveredAt: now,
    });
  }

  return contacts;
}

/**
 * The addresses the GitHub tool observed, turned into contacts.
 *
 * These are observations, not guesses: the address is printed on a public
 * commit page next to the person's name, so they carry the same weight as an
 * address read off a team page — and they are verified the same way.
 */
async function githubContacts(
  companyId: string,
  domain: string,
  outcome: GitHubOutcome,
): Promise<Contact[]> {
  const now = new Date().toISOString();

  const named = outcome.addresses.filter((address) => {
    const name = address.name?.trim();
    // A contact needs a name. An address with no name beside it is a mailbox.
    return Boolean(name) && name !== "Unknown";
  });

  // Verifying an address costs a DNS lookup and two API calls, so the
  // addresses are checked together rather than one after another.
  const verified = await Promise.all(
    named.map((address) =>
      verifyEmail({
        email: address.email,
        companyDomain: domain,
        observedOnPublicPage: true,
      }),
    ),
  );

  return named.map((address, index) => {
    const verification = verified[index]!;
    return {
      id: contactId(companyId, address.email),
      companyId,
      name: address.name.trim(),
      email: address.email,
      sourceUrl: address.sourceUrl,
      sourceNote: `Read from a public GitHub commit page — ${address.note.toLowerCase()}.`,
      verification: verification.status,
      confidence: verification.confidence,
      signals: verification.signals,
      pocRelevant: false,
      discoveredAt: now,
    };
  });
}

/** Applies the ranker's scores to the contacts. */
function applyRankings(contacts: Contact[], raw: unknown): void {
  const data = (raw ?? {}) as Record<string, unknown>;
  const byEmail = new Map<string, Record<string, unknown>>();
  for (const item of Array.isArray(data.rankings) ? data.rankings : []) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const email = asOptionalString(entry.email)?.toLowerCase();
    if (email) byEmail.set(email, entry);
  }

  for (const contact of contacts) {
    const entry = byEmail.get(contact.email.toLowerCase());
    if (!entry) continue;
    const score = typeof entry.relevanceScore === "number" ? entry.relevanceScore : undefined;
    contact.relevanceScore = score === undefined ? undefined : Math.max(0, Math.min(100, score));
    contact.pocRelevant = entry.pocRelevant === true || (contact.relevanceScore ?? 0) >= 45;
    const reason = asOptionalString(entry.relevanceReason);
    if (reason) contact.relevanceReason = reason;
    const department = asOptionalString(entry.department);
    if (department && !contact.department) contact.department = department;
  }
}

/**
 * Runs the whole pipeline for one request.
 *
 * Every stage records a step on the run, so the dashboard shows what is
 * happening while it happens.
 */
export async function runResearchPipeline(request: PipelineRequest): Promise<PipelineOutcome> {
  const { runId, jobUrl, companyUrl, userId } = request;
  const deadline = new Deadline(TOTAL_BUDGET_MS);
  /** The stages that could not be run, in the order they happened. */
  const failures: string[] = [];

  /*
   * The run log, so a slow run can be read rather than guessed at: every
   * phase says how long it took, and how long the run had been going.
   */
  const runStartedAt = Date.now();
  const since = () => Math.round((Date.now() - runStartedAt) / 1000);
  console.log(`[mono] run started — budget ${Math.round(TOTAL_BUDGET_MS / 1000)}s`);

  const model = resolveModel();
  const candidates = model.candidates;

  await updateRun(userId, runId, {
    status: "running",
    step: { label: "Model ready", note: model.primary.label },
  });

  /* ── 1. the job ─────────────────────────────────────────── */
  await updateRun(userId, runId, { step: { label: "Reading the job listing", note: jobUrl } });

  const jobStage = await runSpecialist({
    system: `${JOB_ANALYST}\n${JSON_ONLY}`,
    prompt: [
      `Job listing URL: ${jobUrl}`,
      `Company website: ${companyUrl}`,
      "",
      "Read the listing and return the job profile.",
    ].join("\n"),
    tools: {
      fetch_page: researchTools.fetch_page,
      search_web: researchTools.search_web,
    },
    deadline,
    candidates,
    requireTools: true,
    steps: STAGE_STEPS.job,
    budgetMs: stageBudget(deadline, "job"),
  });

  const jobJson = extractJson(jobStage.text) as { title?: unknown } | null;
  const job = toJobProfile(jobJson, jobUrl);

  if (jobStage.failed) {
    failures.push(`The job listing could not be read: ${jobStage.error}`);
    await updateRun(userId, runId, {
      step: { label: "Job listing unreadable", note: jobStage.error?.slice(0, 200) },
    });
  } else if (jobStage.cutShort || !jobJson?.title) {
    failures.push("The job listing could not be read in time.");
    await updateRun(userId, runId, {
      step: { label: "Job listing unreadable", note: "the stage ran out of time" },
    });
  } else {
    await updateRun(userId, runId, {
      step: { label: "Job analysed", note: `${job.title} · ${job.department ?? "department not stated"}` },
    });
  }

  /* ── 2. the company ──────────────────────────────────────── */
  const domain = new URL(companyUrl).hostname.replace(/^www\./, "");

  await updateRun(userId, runId, { step: { label: "Researching the company", note: domain } });

  const companyStage = await runSpecialist({
    system: `${COMPANY_RESEARCHER}\n${JSON_ONLY}`,
    prompt: [
      `Company website: ${companyUrl}`,
      `Company domain: ${domain}`,
      `Role being hired for: ${job.title}${job.department ? ` (${job.department})` : ""}`,
      job.keywords.length > 0 ? `Job keywords: ${job.keywords.join(", ")}` : "",
      "",
      "Research the company and return the profile.",
    ]
      .filter(Boolean)
      .join("\n"),
    tools: {
      crawl_company: researchTools.crawl_company,
      fetch_page: researchTools.fetch_page,
      search_web: researchTools.search_web,
      company_facts: researchTools.company_facts,
    },
    deadline,
    candidates,
    requireTools: true,
    steps: STAGE_STEPS.company,
    budgetMs: stageBudget(deadline, "company"),
  });

  const companyJson = extractJson(companyStage.text) as { name?: unknown } | null;
  const company = toCompanyProfile(companyJson, companyUrl, domain);

  if (companyStage.failed) {
    failures.push(`The company could not be researched: ${companyStage.error}`);
    await updateRun(userId, runId, {
      step: { label: "Company research incomplete", note: companyStage.error?.slice(0, 200) },
    });
  } else if (companyStage.cutShort || !companyJson?.name) {
    /*
     * A stage that ran out of time has nothing to show, and a profile with no
     * name is a profile that was never written. Saying so is better than
     * claiming a company was researched when it was not.
     */
    failures.push("The company research did not finish in time.");
    await updateRun(userId, runId, {
      step: { label: "Company research incomplete", note: "the stage ran out of time" },
    });
  } else {
    await updateRun(userId, runId, {
      step: { label: "Company researched", note: company.name },
    });
  }

  /* ── 3. the people ───────────────────────────────────────── */
  await updateRun(userId, runId, {
    step: { label: "Looking for people", note: `Target: ${CONTACT_TARGET} cited contacts` },
  });

  /*
   * GitHub is read before the scout starts, because a company site often
   * lists names and titles but publishes no address at all — and a developer
   * publishes their address in commit metadata instead. Reading it here means
   * the scout starts with real, cited people rather than an empty page.
   */
  const github = await githubAddresses({
    domain,
    companyName: company.name,
    limit: 20,
    // GitHub is one source among several: it gets a minute, and never more
    // than the run has left.
    signal: AbortSignal.timeout(Math.max(5_000, Math.min(60_000, deadline.remainingMs))),
  });
  console.log(
    `[mono] GitHub pass took ${since()}s of the run — ${github.addresses.length} addresses`,
  );

  const githubBrief = github.addresses.length
    ? [
        "",
        "Addresses already observed on public pages — each one is printed next to the person's",
        "name on a public commit page:",
        ...github.addresses.map(
          (address) => `- ${address.name} <${address.email}> — ${address.sourceUrl}`,
        ),
      ].join("\n")
    : "";

  const contactStage = await runSpecialist({
    system: `${CONTACT_SCOUT}\n${JSON_ONLY}`,
    prompt: [
      `Company domain: ${domain}`,
      `Company website: ${companyUrl}`,
      `Company name: ${company.name}`,
      `Role being hired for: ${job.title}${job.department ? ` (${job.department})` : ""}`,
      job.keywords.length > 0 ? `Job keywords: ${job.keywords.join(", ")}` : "",
      githubBrief,
      "",
      "Find the people who could hire or influence this role, and return the contacts.",
    ]
      .filter(Boolean)
      .join("\n"),
    tools: {
      crawl_company: researchTools.crawl_company,
      fetch_page: researchTools.fetch_page,
      search_web: researchTools.search_web,
      github_addresses: researchTools.github_addresses,
      verify_email: researchTools.verify_email,
    },
    deadline,
    candidates,
    requireTools: true,
    steps: STAGE_STEPS.contacts,
    budgetMs: stageBudget(deadline, "contacts"),
  });

  const reported = toContacts(extractJson(contactStage.text), company.id, domain);
  const observed = await githubContacts(company.id, domain, github);
  // The scout's version of a person wins on the details it found; the
  // addresses read from GitHub stand on their own.
  const contacts = mergeContacts(observed, reported);
  console.log(
    `[mono] ${reported.length} from the scout, ${observed.length} from GitHub, at ${since()}s`,
  );

  if (contactStage.failed) {
    failures.push(`The people could not be looked for: ${contactStage.error}`);
    await updateRun(userId, runId, {
      step: { label: "Contact search incomplete", note: contactStage.error?.slice(0, 200) },
    });
  } else if (contactStage.cutShort) {
    failures.push("The people could not be looked for in time.");
    await updateRun(userId, runId, {
      step: { label: "Contact search incomplete", note: "the stage ran out of time" },
    });
  } else {
    await updateRun(userId, runId, {
      step: { label: "Contacts found", note: `${contacts.length} people with a source` },
    });
  }

  /* ── 4. who to talk to ───────────────────────────────────── */
  if (contacts.length > 0) {
    await updateRun(userId, runId, { step: { label: "Ranking points of contact", note: job.title } });

    const directory = contacts.map((contact) => ({
      name: contact.name,
      title: contact.title ?? "",
      email: contact.email,
      department: contact.department ?? "",
      verification: contact.verification,
      confidence: contact.confidence,
      sourceUrl: contact.sourceUrl ?? "",
    }));

    const rankStage = await runSpecialist({
      system: `${POC_RANKER}\n${JSON_ONLY}`,
      prompt: [
        "Job profile:",
        JSON.stringify(
          {
            title: job.title,
            seniority: job.seniority,
            department: job.department,
            responsibilities: job.responsibilities,
            requirements: job.requirements,
            skills: job.skills,
            keywords: job.keywords,
          },
          null,
          2,
        ),
        "",
        "Contacts:",
        JSON.stringify(directory, null, 2),
        "",
        "Rank every contact for this role.",
      ].join("\n"),
      deadline,
      candidates,
      steps: STAGE_STEPS.rank,
      budgetMs: stageBudget(deadline, "rank"),
    });

    if (rankStage.failed) {
      failures.push(`The points of contact could not be ranked: ${rankStage.error}`);
    }

    applyRankings(contacts, extractJson(rankStage.text));
    console.log(`[mono] ranking done at ${since()}s of the run`);
  }

  /* ── 5. save ─────────────────────────────────────────────── */
  const existing = await readCompanyRecord(userId, company.id);
  const merged = mergeContacts([...(existing?.contacts ?? [])], contacts);

  company.jobProfile = job;
  company.createdAt = existing?.company.createdAt ?? company.createdAt;
  company.updatedAt = new Date().toISOString();

  const saved = await saveCompanyRecord(userId, company, merged);
  console.log(`[mono] run finished in ${since()}s — ${saved.contacts} contacts`);

  /*
   * Fresh research is the reason the directory is worth reading, so the stale
   * part of it goes when new research arrives.
   */
  try {
    const purged = await purgeExpiredResearch();
    if (purged.companies > 0 || purged.contacts > 0) {
      console.log(
        `[mono] removed ${purged.companies} stale companies and ${purged.contacts} stale contacts`,
      );
    }
  } catch (cause) {
    console.error(
      "[mono] could not remove the stale research:",
      cause instanceof Error ? cause.message : cause,
    );
  }

  /*
   * A run that found nothing at all did not succeed — it failed to reach the
   * model. A run that found some of what it was after is a success with a
   * note, and the note says what was missed.
   */
  const empty = saved.contacts === 0 && failures.length > 0;
  const error = failures.length > 0 ? failures.join(" ") : undefined;

  await updateRun(userId, runId, {
    status: empty ? "failed" : "completed",
    companyId: company.id,
    companyName: company.name,
    ...(empty ? { error } : {}),
    step: {
      label: empty ? "Research failed" : "Research saved",
      note: empty
        ? error?.slice(0, 300)
        : `${saved.contacts} contacts for ${company.name}${failures.length > 0 ? " — some stages could not be reached" : ""}`,
    },
  });

  return {
    status: empty ? "failed" : "completed",
    companyId: company.id,
    companyName: company.name,
    contacts: saved.contacts,
    ...(error ? { error } : {}),
  };
}
