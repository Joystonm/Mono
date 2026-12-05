import type { CompanyProfile, CompanyRecord, Contact, ResearchRun } from "@mono/types";
import { mergeContacts } from "../../packages/mono-core/src/merge";
import * as db from "../mono/db";
import * as files from "../mono/store";
import * as netlifyDb from "../netlify/db";
import { isNetlifyDatabaseConfigured } from "../netlify/mode";
import { isServiceRoleConfigured } from "../supabase/mode";

export { mergeContacts };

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
 * The record as it stands now.
 *
 * Both tiers are read and merged: the file workspace may hold research from
 * an earlier run that the database does not know about, and vice versa.
 *
 * The profile is shared — the company is on file for every account — but the
 * people are not: a run merges with the contacts its own account already has
 * for the company, never with another account's.
 */
export async function readCompanyRecord(
  userId: string | null,
  id: string,
): Promise<CompanyRecord | null> {
  const onDisk = files.readCompany(id, userId);
  const ownOnDisk = files.readOwnCompany(id, userId);

  // The directory is shared, so the database is read whoever researched the
  // company: a run merges its findings with what is already on file. The
  // Netlify Database is the store when it is configured; Supabase's Postgres
  // is the store when there is no Netlify database.
  let inDatabase: CompanyRecord | null = null;
  if (isNetlifyDatabaseConfigured()) {
    inDatabase = await netlifyDb.dbReadCompany(id, userId);
  } else if (isServiceRoleConfigured()) {
    inDatabase = await db.dbReadCompany(id, userId);
  }

  if (!onDisk && !inDatabase) return null;

  const contacts = mergeContacts(
    [...(inDatabase?.contacts ?? []), ...(ownOnDisk?.contacts ?? [])],
    [],
  );

  return {
    company: inDatabase?.company ?? onDisk!.company,
    contacts,
    sample: onDisk?.sample,
    // Whose research this is, so the shared directory can mark it.
    researchedBy: inDatabase?.researchedBy ?? onDisk?.researchedBy ?? null,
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

  if (isNetlifyDatabaseConfigured()) {
    await netlifyDb.dbSaveCompany(userId, record);
    savedTo = "database";
  } else if (userId && isServiceRoleConfigured()) {
    await db.dbSaveCompany(userId, record);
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
  if (userId && isNetlifyDatabaseConfigured()) {
    const row = await netlifyDb.dbReadRun(userId, id);
    if (row) return row;
  } else if (userId && isServiceRoleConfigured()) {
    const row = await db.dbReadRun(userId, id);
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

  if (userId && isNetlifyDatabaseConfigured()) {
    try {
      await netlifyDb.dbWriteRun(userId, next);
    } catch (cause) {
      console.error("[mono] could not write the run row:", cause instanceof Error ? cause.message : cause);
    }
  } else if (userId && isServiceRoleConfigured()) {
    try {
      await db.dbWriteRun(userId, next);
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
