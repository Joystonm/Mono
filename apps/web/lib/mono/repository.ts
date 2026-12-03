import type { CompanyRecord, ResearchRun } from "@mono/types";
import { getCurrentUser } from "@/lib/auth/user";
import * as netlifyDb from "../netlify/db";
import { findBundledCompany, findBundledRun, mergeCompanies, mergeRuns } from "./bundled";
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
 */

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
 * Every company on file, whoever researched it.
 *
 * The directory is shared: a company one account researched is on file for
 * every account, so nobody has to research it twice. The runs are not shared —
 * a run belongs to the account that started it.
 */
export async function listCompanies(userId?: string): Promise<CompanyRecord[]> {
  const mode = storeMode();
  const id = await ownerId(userId);

  if (mode === "supabase") {
    return db.dbListCompanies();
  }

  if (mode === "netlify") {
    return mergeCompanies(await netlifyDb.dbListCompanies());
  }

  return files.listCompanies(id);
}

/** One company, whoever researched it. */
export async function readCompany(id: string, userId?: string): Promise<CompanyRecord | null> {
  const mode = storeMode();
  const owner = await ownerId(userId);

  if (mode === "supabase") {
    return db.dbReadCompany(id);
  }

  if (mode === "netlify") {
    const shared = await netlifyDb.dbReadCompany(id);
    if (shared) return shared;
    return findBundledCompany(id);
  }

  return files.readCompany(id, owner);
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
    return mergeRuns(await netlifyDb.dbListRuns(id, limit)).slice(0, limit);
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
    if (owner) {
      const own = await netlifyDb.dbReadRun(owner, id);
      if (own) return own;
    }
    return findBundledRun(id);
  }

  return files.readRun(id, owner);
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
