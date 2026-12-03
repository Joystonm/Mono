import type { CompanyProfile, CompanyRecord, Contact, ResearchRun } from "@mono/types";
import * as db from "../mono/db";
import * as files from "../mono/store";
import * as netlifyDb from "../netlify/db";
import { isNetlifyDatabaseConfigured } from "../netlify/mode";
import { isServiceRoleConfigured } from "../supabase/mode";

/**
 * Where the research pipeline writes.
 *
 * The pipeline is the only writer: it reads the record that already exists,
 * merges the contacts it found into it and writes the result back — to the
 * JSON workspace on disk, to Postgres when a database is configured, or to
 * both.
 *
 * A Netlify deployment has no writable filesystem, so there the database is
 * the store and the file write is a best-effort copy. A local run has the
 * opposite arrangement, and both end up in the same shape.
 */

/** True when the research belongs in a database rather than in a file. */
function hasDatabase(userId: string | null): boolean {
  if (!userId) return false;
  return isServiceRoleConfigured() || isNetlifyDatabaseConfigured();
}

/** The domain as a record id: `acme.com` becomes `acme.com`. */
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

/**
 * Titles that mean "we did not find a title".
 *
 * A person read off a commit page has a name and an address but no job, so
 * the specialist gives them the plainest honest title it can. That is the
 * right thing to write down, but it must not overwrite a title that was read
 * off the company's own team page in an earlier run.
 */
const GENERIC_TITLES = new Set([
  "engineer",
  "software engineer",
  "developer",
  "employee",
  "team member",
  "staff member",
  "member",
  "worker",
  "unknown",
  "none",
  "n/a",
]);

/** The title worth keeping when two runs disagree. */
function betterTitle(existing: string | undefined, incoming: string | undefined): string | undefined {
  if (!incoming) return existing;
  if (!existing) return incoming;
  const before = existing.trim().toLowerCase();
  const after = incoming.trim().toLowerCase();
  if (before === after) return incoming;
  if (GENERIC_TITLES.has(after) && !GENERIC_TITLES.has(before)) return existing;
  return incoming;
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
      // A later run must not replace a title that was read off the company's
      // own pages with the placeholder a commit page can support.
      title: betterTitle(current.title, contact.title),
      // Never downgrade a confirmed address.
      confidence: Math.max(current.confidence ?? 0, contact.confidence ?? 0),
      verification:
        current.verification === "verified" || contact.verification === "verified"
          ? "verified"
          : (contact.verification ?? current.verification),
      signals: [...new Set([...(current.signals ?? []), ...(contact.signals ?? [])])],
      discoveredAt: current.discoveredAt ?? contact.discoveredAt,
    });
  }

  return [...byEmail.values()].sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
}

/**
 * The record as it stands now.
 *
 * Both tiers are read and merged: the file workspace may hold research from
 * an earlier run that the database does not know about, and vice versa.
 */
export async function readCompanyRecord(
  userId: string | null,
  id: string,
): Promise<CompanyRecord | null> {
  const onDisk = files.readCompany(id, userId);

  let inDatabase: CompanyRecord | null = null;
  if (userId && isServiceRoleConfigured()) {
    inDatabase = await db.dbReadCompany(userId, id);
  } else if (userId && isNetlifyDatabaseConfigured()) {
    inDatabase = await netlifyDb.dbReadCompany(userId, id);
  }

  if (!onDisk && !inDatabase) return null;

  const contacts = mergeContacts(
    [...(inDatabase?.contacts ?? []), ...(onDisk?.contacts ?? [])],
    [],
  );

  return {
    company: inDatabase?.company ?? onDisk!.company,
    contacts,
    sample: onDisk?.sample,
  };
}

/**
 * Writes the company and its contacts.
 *
 * The database is written first when there is one: it is what the dashboard
 * reads on a hosted deployment, and a failure there is worth seeing before
 * the file copy is attempted.
 */
export async function saveCompanyRecord(
  userId: string | null,
  company: CompanyProfile,
  contacts: Contact[],
): Promise<{ savedTo: "database" | "files"; contacts: number }> {
  const existing = await readCompanyRecord(userId, company.id);
  const merged = mergeContacts([...(existing?.contacts ?? [])], contacts);
  const record: CompanyRecord = { company, contacts: merged };

  let savedTo: "database" | "files" = "files";

  if (userId && isServiceRoleConfigured()) {
    await db.dbSaveCompany(userId, record);
    savedTo = "database";
  } else if (userId && isNetlifyDatabaseConfigured()) {
    await netlifyDb.dbSaveCompany(userId, record);
    savedTo = "database";
  }

  try {
    files.writeCompany(record, userId);
  } catch (cause) {
    console.error(
      "[mono] could not write the research file:",
      cause instanceof Error ? cause.message : cause,
    );
  }

  return { savedTo, contacts: merged.length };
}

/** Reads a run from whichever tier holds it. */
export async function readRunRecord(userId: string | null, id: string): Promise<ResearchRun | null> {
  if (userId && isServiceRoleConfigured()) {
    const row = await db.dbReadRun(userId, id);
    if (row) return row;
  } else if (userId && isNetlifyDatabaseConfigured()) {
    const row = await netlifyDb.dbReadRun(userId, id);
    if (row) return row;
  }
  return files.readRun(id, userId);
}

/**
 * Records the state of a run.
 *
 * A step is appended, the timestamp moves, and the result goes to the
 * database and the file. Neither write is allowed to fail the run: a run
 * that cannot write a progress note is still a run.
 */
export async function updateRun(
  userId: string | null,
  id: string,
  patch: Partial<ResearchRun> & { step?: { label: string; note?: string } },
): Promise<ResearchRun | null> {
  const existing = await readRunRecord(userId, id);
  if (!existing) return null;

  const at = new Date().toISOString();
  const steps = patch.step
    ? [...(existing.steps ?? []), { label: patch.step.label, note: patch.step.note, at }]
    : (existing.steps ?? []);

  const next: ResearchRun = { ...existing, ...patch, steps, updatedAt: at };
  delete (next as { step?: unknown }).step;

  if (userId && isServiceRoleConfigured()) {
    try {
      await db.dbWriteRun(userId, next);
    } catch (cause) {
      console.error("[mono] could not write the run row:", cause instanceof Error ? cause.message : cause);
    }
  } else if (userId && isNetlifyDatabaseConfigured()) {
    try {
      await netlifyDb.dbWriteRun(userId, next);
    } catch (cause) {
      console.error("[mono] could not write the run row:", cause instanceof Error ? cause.message : cause);
    }
  }

  try {
    files.writeRun(next, userId ?? next.userId ?? null);
  } catch (cause) {
    console.error("[mono] could not write the run file:", cause instanceof Error ? cause.message : cause);
  }

  return next;
}
