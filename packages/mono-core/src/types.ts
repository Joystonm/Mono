/**
 * Shared domain model for Mono.
 *
 * These types are the contract between the research pipeline (which performs
 * the research) and the dashboard (which renders it). They are type-only, so
 * both sides can import them without sharing any runtime code.
 */

export type RunStatus = "queued" | "running" | "completed" | "failed";

export interface RunStep {
  label: string;
  at: string;
  note?: string;
}

export interface ResearchRun {
  id: string;
  sessionId?: string;
  jobUrl: string;
  /** The durable path of an uploaded listing, when the listing is a file. */
  jobPath?: string;
  companyUrl: string;
  companyId?: string;
  companyName?: string;
  status: RunStatus;
  error?: string;
  createdAt: string;
  updatedAt: string;
  steps: RunStep[];
  /** True for the bundled sample run, which did not come from the agent. */
  sample?: boolean;
  /**
   * The account that asked for the run, when Mono is running with Supabase.
   * Ownership is never guessed: it is stamped on the run when the run starts.
   */
  userId?: string;
}

/** A parsed job description: what the role is and what it needs. */
export interface JobProfile {
  title: string;
  seniority?: string;
  department?: string;
  location?: string;
  remote?: boolean;
  employmentType?: string;
  company?: string;
  responsibilities: string[];
  requirements: string[];
  skills: string[];
  keywords: string[];
  hiringSignals?: string[];
  summary?: string;
  sourceUrl: string;
}

export interface SourceLink {
  label: string;
  url: string;
}

export interface NewsItem {
  title: string;
  url: string;
  date?: string;
}

/** Everything Mono learned about a company. */
export interface CompanyProfile {
  id: string;
  name: string;
  website: string;
  domain: string;
  description?: string;
  industry?: string;
  employeeCount?: string;
  headquarters?: string;
  founded?: string;
  funding?: string;
  products?: string[];
  techStack?: string[];
  hiringTeam?: string[];
  news?: NewsItem[];
  jobProfile?: JobProfile;
  summary?: string;
  /** Qualifications on the research itself — gaps in the sources, caveats. */
  notes?: string;
  sources: SourceLink[];
  createdAt: string;
  updatedAt: string;
}

/**
 * How confident Mono is that an address is real and reachable.
 *
 * - `verified`  the exact address was observed on a public page
 * - `likely`    derived from a confirmed domain pattern and the domain has MX
 * - `unverified` derived, but nothing corroborated it
 * - `invalid`   malformed, or the domain has no mail exchanger
 * - `role`      a shared team mailbox (info@, hiring@…) rather than a person
 */
export type VerificationStatus = "verified" | "likely" | "unverified" | "invalid" | "role";

export interface Contact {
  id: string;
  companyId: string;
  name: string;
  title?: string;
  email: string;
  department?: string;
  location?: string;
  linkedin?: string;
  sourceUrl?: string;
  sourceNote?: string;
  verification: VerificationStatus;
  /** 0 – 1 */
  confidence: number;
  /** Which signals fired, e.g. ["public-page", "mx", "pattern"] */
  signals: string[];
  /** Is this person a plausible point of contact for the analysed job? */
  pocRelevant: boolean;
  /** 0 – 100 */
  relevanceScore?: number;
  relevanceReason?: string;
  discoveredAt: string;
}

export interface CompanyRecord {
  company: CompanyProfile;
  contacts: Contact[];
  /**
   * True when the record came from the bundled sample dataset rather than a
   * live research run. The dashboard labels these so sample rows are never
   * mistaken for findings the agent actually produced.
   */
  sample?: boolean;
  /**
   * The account that researched the company, when the store knows it.
   *
   * The directory is shared — a company researched by one account is on file
   * for every account — so this says whose research is on file, not who may
   * see it.
   */
  researchedBy?: string | null;
}

/** A single web-search result. */
export interface SearchResult {
  title: string;
  url: string;
  snippet?: string;
}

export interface FetchedPage {
  url: string;
  finalUrl: string;
  status: number;
  title: string;
  text: string;
  links: { url: string; text: string }[];
  emails: string[];
  truncated: boolean;
}
