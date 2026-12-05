import type {
  CompanyProfile,
  Contact,
  NewsItem,
  ResearchRun,
  RunStep,
  SourceLink,
} from "./types";
import { asTimestamp } from "./time";

/**
 * The Postgres shape of Mono's research.
 *
 * Both sides of the database need to agree on it — the dashboard writes rows
 * and the research pipeline writes rows — so the mapping lives here, next to
 * the domain types it mirrors, rather than in either application.
 */

export interface CompanyRow {
  /**
   * The account whose research this row holds.
   *
   * The directory is shared, so this is attribution rather than ownership:
   * every account can read the row, and the account that researched it last
   * is the one named here.
   */
  user_id: string | null;
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  description: string | null;
  industry: string | null;
  employee_count: string | null;
  headquarters: string | null;
  founded: string | null;
  funding: string | null;
  products: unknown;
  tech_stack: unknown;
  hiring_team: unknown;
  news: unknown;
  job_profile: unknown;
  summary: string | null;
  notes: string | null;
  sources: unknown;
  sample: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface ContactRow {
  /** The account whose research this row holds. Attribution, not ownership. */
  user_id: string | null;
  id: string;
  company_id: string;
  name: string;
  title: string | null;
  email: string;
  department: string | null;
  location: string | null;
  linkedin: string | null;
  source_url: string | null;
  source_note: string | null;
  verification: Contact["verification"];
  confidence: number;
  signals: unknown;
  poc_relevant: boolean;
  relevance_score: number | null;
  relevance_reason: string | null;
  sample: boolean;
  discovered_at: string | Date;
}

export interface RunRow {
  id: string;
  user_id: string;
  session_id: string | null;
  job_url: string;
  job_path: string | null;
  company_url: string;
  company_id: string | null;
  company_name: string | null;
  status: ResearchRun["status"];
  error: string | null;
  steps: unknown;
  sample: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

/* ── coercion ───────────────────────────────────────────────── */

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asObject<T>(value: unknown): T | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/* ── mapping ────────────────────────────────────────────────── */

export function companyToRow(
  company: CompanyProfile,
  userId: string | null,
  sample: boolean,
): CompanyRow {
  return {
    user_id: userId,
    id: company.id,
    name: company.name,
    website: company.website ?? null,
    domain: company.domain ?? null,
    description: company.description ?? null,
    industry: company.industry ?? null,
    employee_count: company.employeeCount ?? null,
    headquarters: company.headquarters ?? null,
    founded: company.founded ?? null,
    funding: company.funding ?? null,
    products: company.products ?? [],
    tech_stack: company.techStack ?? [],
    hiring_team: company.hiringTeam ?? [],
    news: company.news ?? [],
    job_profile: company.jobProfile ?? null,
    summary: company.summary ?? null,
    notes: company.notes ?? null,
    sources: company.sources ?? [],
    sample,
    created_at: asTimestamp(company.createdAt),
    updated_at: asTimestamp(company.updatedAt),
  };
}

export function rowToCompany(row: CompanyRow): CompanyProfile {
  return {
    id: row.id,
    name: row.name,
    website: row.website ?? "",
    domain: row.domain ?? "",
    description: row.description ?? undefined,
    industry: row.industry ?? undefined,
    employeeCount: row.employee_count ?? undefined,
    headquarters: row.headquarters ?? undefined,
    founded: row.founded ?? undefined,
    funding: row.funding ?? undefined,
    products: asArray<string>(row.products),
    techStack: asArray<string>(row.tech_stack),
    hiringTeam: asArray<string>(row.hiring_team),
    news: asArray<NewsItem>(row.news),
    jobProfile: asObject<CompanyProfile["jobProfile"]>(row.job_profile),
    summary: row.summary ?? undefined,
    notes: row.notes ?? undefined,
    sources: asArray<SourceLink>(row.sources),
    createdAt: asTimestamp(row.created_at),
    updatedAt: asTimestamp(row.updated_at),
  };
}

export function contactToRow(
  contact: Contact,
  userId: string | null,
  sample: boolean,
): ContactRow {
  return {
    user_id: userId,
    id: contact.id,
    company_id: contact.companyId,
    name: contact.name,
    title: contact.title ?? null,
    email: contact.email,
    department: contact.department ?? null,
    location: contact.location ?? null,
    linkedin: contact.linkedin ?? null,
    source_url: contact.sourceUrl ?? null,
    source_note: contact.sourceNote ?? null,
    verification: contact.verification,
    confidence: contact.confidence ?? 0,
    signals: contact.signals ?? [],
    poc_relevant: contact.pocRelevant ?? false,
    relevance_score: contact.relevanceScore ?? null,
    relevance_reason: contact.relevanceReason ?? null,
    sample,
    discovered_at: asTimestamp(contact.discoveredAt),
  };
}

export function rowToContact(row: ContactRow): Contact {
  return {
    id: row.id,
    companyId: row.company_id,
    name: row.name,
    title: row.title ?? undefined,
    email: row.email,
    department: row.department ?? undefined,
    location: row.location ?? undefined,
    linkedin: row.linkedin ?? undefined,
    sourceUrl: row.source_url ?? undefined,
    sourceNote: row.source_note ?? undefined,
    verification: row.verification,
    confidence: row.confidence ?? 0,
    signals: asArray<string>(row.signals),
    pocRelevant: row.poc_relevant ?? false,
    relevanceScore: row.relevance_score ?? undefined,
    relevanceReason: row.relevance_reason ?? undefined,
    discoveredAt: asTimestamp(row.discovered_at),
  };
}

export function runToRow(run: ResearchRun, userId: string): RunRow {
  return {
    id: run.id,
    user_id: userId,
    session_id: run.sessionId ?? null,
    job_url: run.jobUrl,
    job_path: run.jobPath ?? null,
    company_url: run.companyUrl,
    company_id: run.companyId ?? null,
    company_name: run.companyName ?? null,
    status: run.status,
    error: run.error ?? null,
    steps: run.steps ?? [],
    sample: run.sample ?? false,
    created_at: asTimestamp(run.createdAt),
    updated_at: asTimestamp(run.updatedAt),
  };
}

export function rowToRun(row: RunRow): ResearchRun {
  return {
    id: row.id,
    sessionId: row.session_id ?? undefined,
    jobUrl: row.job_url,
    jobPath: row.job_path ?? undefined,
    companyUrl: row.company_url,
    companyId: row.company_id ?? undefined,
    companyName: row.company_name ?? undefined,
    status: row.status,
    error: row.error ?? undefined,
    createdAt: asTimestamp(row.created_at),
    updatedAt: asTimestamp(row.updated_at),
    steps: asArray<RunStep>(row.steps),
    sample: row.sample || undefined,
    userId: row.user_id,
  };
}
