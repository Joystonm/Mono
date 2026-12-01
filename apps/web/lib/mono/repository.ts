import type { CompanyRecord, ResearchRun } from "@mono/types";
import { getCurrentUser } from "@/lib/auth/user";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import * as db from "./db";
import * as files from "./store";

/**
 * One way in to Mono's research.
 *
 * Mono keeps its research in one of two places, and the pages never have
 * to know which:
 *
 * - **Local** — plain JSON under `data/`, read by `store.ts`. No account,
 *   no database, nothing to set up.
 * - **Supabase** — Postgres, one row per company, contact and run, each
 *   owned by the user who asked for it.
 *
 * Both paths return the same domain types, so the dashboard is identical
 * either way.
 */

/**
 * Whose research to read.
 *
 * An explicit id wins — the watchdog and the agent know which user a run
 * belongs to. Otherwise it is whoever is signed in.
 */
async function ownerId(explicit?: string): Promise<string | null> {
  if (explicit) return explicit;
  const user = await getCurrentUser();
  return user?.id ?? null;
}

export async function listCompanies(userId?: string): Promise<CompanyRecord[]> {
  if (!isSupabaseConfigured()) return files.listCompanies(await ownerId(userId));
  const id = await ownerId(userId);
  if (!id) return [];
  return db.dbListCompanies(id);
}

export async function readCompany(id: string, userId?: string): Promise<CompanyRecord | null> {
  if (!isSupabaseConfigured()) return files.readCompany(id, await ownerId(userId));
  const owner = await ownerId(userId);
  if (!owner) return null;
  return db.dbReadCompany(owner, id);
}

export async function listRuns(limit = 20, userId?: string): Promise<ResearchRun[]> {
  if (!isSupabaseConfigured()) return files.listRuns(limit, await ownerId(userId));
  const id = await ownerId(userId);
  if (!id) return [];
  return db.dbListRuns(id, limit);
}

export async function readRun(id: string, userId?: string): Promise<ResearchRun | null> {
  if (!isSupabaseConfigured()) return files.readRun(id, await ownerId(userId));
  const owner = await ownerId(userId);
  if (!owner) return null;
  return db.dbReadRun(owner, id);
}

/**
 * Every run that is still going, across every account.
 *
 * The watchdog runs outside a request, so it cannot know whose runs to look
 * at — it needs all of them.
 */
export async function listActiveRuns(): Promise<ResearchRun[]> {
  if (!isSupabaseConfigured()) {
    return files
      .listAllRuns(50)
      .filter((run) => run.status === "running" || run.status === "queued");
  }
  return db.dbListActiveRuns();
}

/**
 * Records the state of a run.
 *
 * In Postgres mode the row is written first and the JSON file second: the
 * file is the agent's workspace and can be missing on a read-only host,
 * while the database is what the dashboard reads.
 */
export async function writeRun(run: ResearchRun, userId?: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    files.writeRun(run, userId ?? run.userId ?? null);
    return;
  }

  const id = await ownerId(userId);
  if (id) await db.dbWriteRun(id, run);

  try {
    files.writeRun(run);
  } catch {
    // A read-only filesystem is not a reason to lose the run.
  }
}

export { db };
