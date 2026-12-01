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

/**
 * Where one account's own research lives.
 *
 * The research in `data/` belongs to the workspace and ships with the
 * repository. What an account produces itself is written under
 * `data/accounts/<id>/`, so two people using the same machine never end up
 * looking at each other's contacts.
 */
export function accountDir(userId?: string | null): string | null {
  if (!userId) return null;
  return join(dataDir(), "accounts", userId);
}

function companiesDir(userId?: string | null): string {
  const own = accountDir(userId);
  return own ? join(own, "companies") : join(dataDir(), "companies");
}

function runsDir(userId?: string | null): string {
  const own = accountDir(userId);
  return own ? join(own, "runs") : join(dataDir(), "runs");
}

/** The ids of the accounts that have research on this machine. */
function accountIds(): string[] {
  const root = join(dataDir(), "accounts");
  if (!existsSync(root)) return [];
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export function ensureDirs(): void {
  mkdirSync(companiesDir(), { recursive: true });
  mkdirSync(runsDir(), { recursive: true });
}

export function ensureAccountDirs(userId?: string | null): void {
  const own = accountDir(userId);
  if (!own) return;
  mkdirSync(join(own, "companies"), { recursive: true });
  mkdirSync(join(own, "runs"), { recursive: true });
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

export function saveCompany(
  company: CompanyProfile,
  contacts: Contact[],
  userId?: string | null,
): CompanyRecord {
  ensureDirs();
  ensureAccountDirs(userId);
  const record: CompanyRecord = { company, contacts };
  writeJsonAtomic(join(companiesDir(userId), `${company.id}.json`), record);
  return record;
}

export function readCompany(id: string, userId?: string | null): CompanyRecord | null {
  if (userId) {
    const own = readJson<CompanyRecord>(join(companiesDir(userId), `${id}.json`));
    if (own?.company) return own;
  }
  return readJson<CompanyRecord>(join(companiesDir(), `${id}.json`));
}

/**
 * The saved companies.
 *
 * Without an owner this is the shared tier only — the agent should not be
 * able to read one account's directory on another's behalf.
 */
export function listCompanies(userId?: string | null): CompanyRecord[] {
  ensureDirs();
  const own = userId ? readCompanyDir(companiesDir(userId)) : [];
  const shared = readCompanyDir(companiesDir());
  return [...own, ...shared]
    .filter((record): record is CompanyRecord => Boolean(record?.company))
    .sort((a, b) => (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""));
}

function readCompanyDir(dir: string): CompanyRecord[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<CompanyRecord>(join(dir, file)))
    .filter((record): record is CompanyRecord => Boolean(record?.company));
}

export function saveRun(run: ResearchRun): ResearchRun {
  ensureDirs();
  ensureAccountDirs(run.userId);
  writeJsonAtomic(join(runsDir(run.userId), `${run.id}.json`), run);
  return run;
}

/**
 * Where a run lives.
 *
 * The dashboard creates the run in the account's own directory; the agent
 * has to find it again from nothing but its id.
 */
function findRunFile(id: string): { file: string; userId?: string } | null {
  const shared = join(runsDir(), `${id}.json`);
  if (existsSync(shared)) return { file: shared };
  for (const account of accountIds()) {
    const file = join(runsDir(account), `${id}.json`);
    if (existsSync(file)) return { file, userId: account };
  }
  return null;
}

export function readRun(id: string): ResearchRun | null {
  const found = findRunFile(id);
  if (!found) return null;
  return readJson<ResearchRun>(found.file);
}

export function listRuns(limit = 25, userId?: string | null): ResearchRun[] {
  ensureDirs();
  const own = userId ? readRunDir(runsDir(userId)) : [];
  const shared = readRunDir(runsDir());
  return [...own, ...shared]
    .filter((run): run is ResearchRun => Boolean(run))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, limit);
}

function readRunDir(dir: string): ResearchRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<ResearchRun>(join(dir, file)))
    .filter((run): run is ResearchRun => Boolean(run));
}

export function updateRun(
  id: string,
  patch: Partial<ResearchRun> & { step?: { label: string; note?: string } },
): ResearchRun | null {
  const found = findRunFile(id);
  if (!found) return null;
  const existing = readJson<ResearchRun>(found.file);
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
  writeJsonAtomic(found.file, next);
  return next;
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
