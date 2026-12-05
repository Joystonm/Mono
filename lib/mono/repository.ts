import type { CompanyRecord, Contact, ResearchRun } from "@mono/types";
import { mergeContacts } from "../../packages/mono-core/src/merge";
import { getCurrentUser } from "../auth/user";
import * as netlifyDb from "../netlify/db";
import { findBundledCompany, mergeCompanies } from "./bundled";
import * as db from "./db";
import { storeMode } from "./mode";
import * as files from "./store";

/**
 * One way in to Mono's research.
 *
 * Mono keeps its research in one of three places, and the pages never have
 * to know which:
 *
 * - **files** — plain JSON under `data/`, read by `store.ts`. No account,
 *   no database, nothing to set up.
 * - **supabase** — Postgres, one row per company, contact and run, each
 *   owned by the user who asked for it.
 * - **netlify** — Netlify Database, the same rows in the Postgres Netlify
 *   provisions for a deployment, plus the research that ships with the
 *   repository.
 *
 * All three return the same domain types, so the dashboard is identical
 * whichever one is in play.
 *
 * What is shared and what is not:
 *
 * - **Companies are shared.** A company one account researched is on file for
 *   every account, so nobody has to research it twice. The people published
 *   with it — the research that ships with the repository — are on file too.
 * - **Contacts and runs belong to the account.** A contact is the output of
 *   one account's research, and a run belongs to the account that started it.
 *   Neither is handed to another account.
 */

/** A contact, with the company it was found for. */
export type DirectoryContact = Contact & {
  companyName: string;
  companyId: string;
  sample?: boolean;
};

/**
 * Whose research to read.
 *
 * An explicit id wins — the watchdog and the research pipeline know which
 * user a run belongs to. Otherwise it is whoever is signed in.
 */
async function ownerId(explicit?: string): Promise<string | null> {
  if (explicit) return explicit;
  const user = await getCurrentUser();
  return user?.id ?? null;
}

/**
 * Why the last read failed, if it did.
 *
 * A deployment whose database cannot be reached should still show the
 * research that ships with the app rather than a blank page. The reason is
 * kept so the dashboard can say what went wrong instead of quietly showing
 * an empty directory.
 */
let readFailure: string | null = null;

/** The reason the last read failed, or null when the last read worked. */
export function readFailureReason(): string | null {
  return readFailure;
}

/**
 * A read that failed.
 *
 * The reason is logged and kept, and the fallback stands in for the data: the
 * research that ships with the app is a better answer than a blank page, and
 * the dashboard says what it could not reach.
 */
function failed<T>(error: unknown, fallback: () => T): T {
  readFailure = error instanceof Error ? error.message : String(error);
  console.error("[mono] the research store could not be read:", error);
  return fallback();
}

/**
 * Every company on file, whoever researched it.
 *
 * The directory is shared: a company one account researched is on file for
 * every account, so nobody has to research it twice. The contacts that come
 * with it are the ones the reader found themselves.
 */
export async function listCompanies(userId?: string): Promise<CompanyRecord[]> {
  const mode = storeMode();
  const id = await ownerId(userId);

  if (mode === "supabase") {
    try {
      const records = await db.dbListCompanies(id);
      readFailure = null;
      return records;
    } catch (error) {
      return failed(error, () => []);
    }
  }

  if (mode === "netlify") {
    try {
      const records = mergeCompanies(await netlifyDb.dbListCompanies(id));
      readFailure = null;
      return records;
    } catch (error) {
      // The research that ships with the app is still on file.
      return failed(error, () => mergeCompanies([]));
    }
  }

  return files.listCompanies(id);
}

/** One company, whoever researched it. */
export async function readCompany(id: string, userId?: string): Promise<CompanyRecord | null> {
  const mode = storeMode();
  const owner = await ownerId(userId);

  if (mode === "supabase") {
    try {
      const record = await db.dbReadCompany(id, owner);
      readFailure = null;
      return record;
    } catch (error) {
      return failed(error, () => null);
    }
  }

  if (mode === "netlify") {
    try {
      const own = await netlifyDb.dbReadCompany(id, owner);
      const published = findBundledCompany(id);
      if (!own) return published;
      if (!published) return own;
      // The live record has the fresher facts; the published contacts stay on
      // file for the company, and the live ones win where both describe the
      // same person.
      readFailure = null;
      return { ...own, contacts: mergeContacts(published.contacts, own.contacts) };
    } catch (error) {
      return failed(error, () => findBundledCompany(id));
    }
  }

  return files.readCompany(id, owner);
}

/**
 * The contacts the account found.
 *
 * This is the account's own directory: what it researched, what it filters,
 * ranks and exports. The contacts published with the shared directory are on
 * the company pages, not here — this is the list you are going to email.
 */
export async function listContacts(userId?: string): Promise<DirectoryContact[]> {
  const mode = storeMode();
  const id = await ownerId(userId);

  const rows =
    mode === "supabase"
      ? await db.dbListContacts(id)
      : mode === "netlify"
        ? await netlifyDb.dbListContacts(id).catch((error) => failed(error, () => []))
        : await files.listContacts(id);

  return rows.map(({ contact, companyName, companyId }) => ({
    ...contact,
    companyName,
    companyId,
  }));
}

export async function listRuns(limit = 20, userId?: string): Promise<ResearchRun[]> {
  const mode = storeMode();
  const id = await ownerId(userId);

  if (mode === "supabase") {
    if (!id) return [];
    return db.dbListRuns(id, limit);
  }

  if (mode === "netlify") {
    if (!id) return [];
    try {
      const runs = await netlifyDb.dbListRuns(id, limit);
      readFailure = null;
      return runs;
    } catch (error) {
      return failed(error, () => []);
    }
  }

  return files.listRuns(limit, id);
}

export async function readRun(id: string, userId?: string): Promise<ResearchRun | null> {
  const mode = storeMode();
  const owner = await ownerId(userId);

  if (mode === "supabase") {
    if (!owner) return null;
    return db.dbReadRun(owner, id);
  }

  if (mode === "netlify") {
    if (!owner) return null;
    try {
      const run = await netlifyDb.dbReadRun(owner, id);
      readFailure = null;
      return run;
    } catch (error) {
      return failed(error, () => null);
    }
  }

  return files.readOwnRun(id, owner);
}

/**
 * Every run that is still going, across every account.
 *
 * The watchdog runs outside a request, so it cannot know whose runs to look
 * at — it needs all of them.
 */
export async function listActiveRuns(): Promise<ResearchRun[]> {
  const mode = storeMode();

  if (mode === "supabase") return db.dbListActiveRuns();
  if (mode === "netlify") return netlifyDb.dbListActiveRuns();

  return files
    .listAllRuns(50)
    .filter((run) => run.status === "running" || run.status === "queued");
}

/**
 * Records the state of a run.
 *
 * In a database mode the row is written there: it is what the dashboard
 * reads, and a deployment has no other place to write. In the Supabase mode
 * the JSON file is written second, as the research pipeline's own workspace —
 * a read-only host is not a reason to lose the run.
 */
export async function writeRun(run: ResearchRun, userId?: string): Promise<void> {
  const mode = storeMode();
  const owner = userId ?? run.userId ?? null;

  if (mode === "supabase") {
    const id = await ownerId(userId);
    if (id) await db.dbWriteRun(id, run);

    try {
      files.writeRun(run);
    } catch {
      // A read-only filesystem is not a reason to lose the run.
    }
    return;
  }

  if (mode === "netlify") {
    if (owner) await netlifyDb.dbWriteRun(owner, run);
    return;
  }

  files.writeRun(run, owner);
}

/**
 * How long research stays in the directory.
 *
 * A contact directory is only worth reading while it is current, so research
 * older than this is deleted rather than shown. A month is the default; a
 * deployment can set it with `MONO_RESEARCH_TTL_DAYS`.
 */
export function researchTtlDays(): number {
  const raw = Number(process.env.MONO_RESEARCH_TTL_DAYS);
  if (!Number.isFinite(raw) || raw <= 0) return 30;
  return Math.floor(raw);
}

/**
 * Deletes research that has gone stale.
 *
 * Called after a run is saved and by the scheduled function, so the directory
 * only ever holds what is still worth sending email to.
 */
export async function purgeExpiredResearch(): Promise<{
  companies: number;
  contacts: number;
  runs: number;
}> {
  const mode = storeMode();
  const ttl = researchTtlDays();

  if (mode === "supabase") return db.dbPurgeExpired(ttl);
  if (mode === "netlify") return netlifyDb.dbPurgeExpired(ttl);

  const purged = files.purgeExpired(ttl);
  return { companies: purged.companies, contacts: 0, runs: purged.runs };
}

export { db };
