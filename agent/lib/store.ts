import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CompanyProfile, CompanyRecord, Contact, ResearchRun } from "../../packages/mono-core/src/types";
import { findRepoRoot } from "./env";
import { isConfigured } from "./supabase";

/**
 * Mono's persistence layer.
 *
 * A flat, human-readable JSON store keeps the research artefacts inspectable
 * (`data/companies/<id>.json`, `data/runs/<id>.json`) and lets the dashboard
 * read exactly what the agent wrote. Writes are atomic — a crash mid-research
 * can never leave a half-written company behind.
 */

export function dataDir(): string {
  const override = process.env.MONO_DATA_DIR?.trim();
  if (override) return override;
  return join(findRepoRoot(), "data");
}

function companiesDir(): string {
  return join(dataDir(), "companies");
}

function runsDir(): string {
  return join(dataDir(), "runs");
}

export function ensureDirs(): void {
  mkdirSync(companiesDir(), { recursive: true });
  mkdirSync(runsDir(), { recursive: true });
}

function writeJsonAtomic(file: string, value: unknown): void {
  try {
    mkdirSync(join(file, ".."), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(value, null, 2), "utf8");
    renameSync(temp, file);
  } catch (cause) {
    /*
     * A read-only host — a serverless filesystem, a container without a
     * writable volume — is not a reason to lose a research run: when
     * Postgres is configured it is the store, and the file is a copy.
     */
    if (!isConfigured()) throw cause;
  }
}

function readJson<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function slugifyDomain(domain: string): string {
  return (
    domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]!
      .replace(/[^a-z0-9.-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "unknown"
  );
}

export function companyIdFor(domain: string): string {
  return slugifyDomain(domain);
}

/** Stable contact id, so re-running research updates instead of duplicating. */
export function contactId(companyId: string, email: string): string {
  const local = email.split("@")[0] ?? email;
  const normalized = local.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return `${companyId}:${normalized}`;
}

export function saveCompany(company: CompanyProfile, contacts: Contact[]): CompanyRecord {
  ensureDirs();
  const record: CompanyRecord = { company, contacts };
  writeJsonAtomic(join(companiesDir(), `${company.id}.json`), record);
  return record;
}

export function readCompany(id: string): CompanyRecord | null {
  return readJson<CompanyRecord>(join(companiesDir(), `${id}.json`));
}

export function listCompanies(): CompanyRecord[] {
  ensureDirs();
  return readdirSync(companiesDir())
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<CompanyRecord>(join(companiesDir(), file)))
    .filter((record): record is CompanyRecord => Boolean(record?.company))
    .sort((a, b) => (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""));
}

export function saveRun(run: ResearchRun): ResearchRun {
  ensureDirs();
  writeJsonAtomic(join(runsDir(), `${run.id}.json`), run);
  return run;
}

export function readRun(id: string): ResearchRun | null {
  return readJson<ResearchRun>(join(runsDir(), `${id}.json`));
}

export function listRuns(limit = 25): ResearchRun[] {
  ensureDirs();
  return readdirSync(runsDir())
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<ResearchRun>(join(runsDir(), file)))
    .filter((run): run is ResearchRun => Boolean(run))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, limit);
}

export function updateRun(
  id: string,
  patch: Partial<ResearchRun> & { step?: { label: string; note?: string } },
): ResearchRun | null {
  const existing = readRun(id);
  if (!existing) return null;
  const steps = patch.step
    ? [...(existing.steps ?? []), { label: patch.step.label, note: patch.step.note, at: new Date().toISOString() }]
    : existing.steps ?? [];
  const next: ResearchRun = {
    ...existing,
    ...patch,
    steps,
    updatedAt: new Date().toISOString(),
  };
  delete (next as { step?: unknown }).step;
  return saveRun(next);
}

/** Merge newly discovered contacts into a saved company, keeping the best data. */
export function mergeContacts(existing: Contact[], incoming: Contact[]): Contact[] {
  const byEmail = new Map<string, Contact>();
  for (const contact of existing) byEmail.set(contact.email.toLowerCase(), contact);

  for (const contact of incoming) {
    const key = contact.email.toLowerCase();
    const current = byEmail.get(key);
    if (!current) {
      byEmail.set(key, contact);
      continue;
    }
    byEmail.set(key, {
      ...current,
      ...Object.fromEntries(
        Object.entries(contact).filter(([, value]) => value !== undefined && value !== "" && value !== null),
      ),
      // Never downgrade a confirmed address.
      confidence: Math.max(current.confidence ?? 0, contact.confidence ?? 0),
      verification:
        current.verification === "verified" || contact.verification === "verified"
          ? "verified"
          : contact.verification ?? current.verification,
      signals: [...new Set([...(current.signals ?? []), ...(contact.signals ?? [])])],
      discoveredAt: current.discoveredAt ?? contact.discoveredAt,
    });
  }

  return [...byEmail.values()].sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
}
