import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CompanyProfile, CompanyRecord, Contact, ResearchRun, RunStep } from "../../packages/mono-core/src/types";
import {
  asArray,
  companyToRow,
  contactToRow,
  rowToCompany,
  rowToContact,
  type CompanyRow,
  type ContactRow,
} from "../../packages/mono-core/src/rows";
import { loadEnv } from "./env";

/**
 * The agent's side of Postgres.
 *
 * Mono's agent writes files, not rows: `save_research` is the only tool that
 * persists a result. When a Supabase project is configured, that same write
 * is mirrored into the database, so a run lands even when nobody is looking
 * at the dashboard and so several people can share one deployment.
 *
 * The service role is used because the agent is the server: it writes on
 * behalf of the account that started the run, and it resolves that account
 * from the run itself rather than assuming one.
 */

let cached: SupabaseClient | null = null;

function env(): { url: string; key: string } | null {
  loadEnv();
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

/** True when the agent should mirror its writes into Postgres. */
export function isConfigured(): boolean {
  return env() !== null;
}

function client(): SupabaseClient | null {
  const config = env();
  if (!config) return null;
  if (!cached) {
    cached = createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

/**
 * Who a run belongs to.
 *
 * The database is asked first and the run file second: on a read-only host
 * the file may be missing, and ownership is never guessed.
 */
export async function readRunOwner(runId: string): Promise<string | null> {
  const supabase = client();
  if (!supabase) return null;

  const { data } = await supabase
    .from("runs")
    .select("user_id")
    .eq("id", runId)
    .order("created_at", { ascending: false })
    .limit(1);

  const rows = (data ?? []) as { user_id?: string }[];
  return rows[0]?.user_id ?? null;
}

/** The saved record for a company, so a new run can merge into it. */
export async function readCompanyRecord(
  userId: string,
  companyId: string,
): Promise<CompanyRecord | null> {
  const supabase = client();
  if (!supabase) return null;

  const { data: companyRow } = await supabase
    .from("companies")
    .select("*")
    .eq("user_id", userId)
    .eq("id", companyId)
    .maybeSingle();
  if (!companyRow) return null;

  const { data: contactRows } = await supabase
    .from("contacts")
    .select("*")
    .eq("user_id", userId)
    .eq("company_id", companyId);

  const row = companyRow as CompanyRow;
  return {
    company: rowToCompany(row),
    contacts: ((contactRows ?? []) as ContactRow[]).map(rowToContact),
    sample: row.sample || undefined,
  };
}

/**
 * Writes a finished run to Postgres.
 *
 * The company row is upserted and its contacts are replaced wholesale — the
 * agent merges before it saves, so the set is exactly what was researched.
 * The run row is left to `updateRunRow`, which never touches the columns the
 * dashboard already wrote.
 */
export async function upsertResearch(input: {
  userId: string;
  company: CompanyProfile;
  contacts: Contact[];
}): Promise<boolean> {
  const supabase = client();
  if (!supabase) return false;

  const { userId, company, contacts } = input;
  const sample = false;

  const { error: companyError } = await supabase
    .from("companies")
    .upsert(companyToRow(company, userId, sample), { onConflict: "user_id,id" });
  if (companyError) throw new Error(companyError.message);

  await supabase.from("contacts").delete().eq("user_id", userId).eq("company_id", company.id);
  if (contacts.length > 0) {
    const { error: contactError } = await supabase
      .from("contacts")
      .insert(contacts.map((contact) => contactToRow(contact, userId, sample)));
    if (contactError) throw new Error(contactError.message);
  }

  return true;
}

/**
 * Updates a run row without disturbing the columns the dashboard wrote.
 *
 * `job_url`, `company_url` and the owner stay as they were: the agent only
 * knows about the run's outcome, and a run row must not be rebuilt from the
 * agent's side.
 */
export async function updateRunRow(
  userId: string,
  runId: string,
  patch: {
    status?: ResearchRun["status"];
    companyId?: string;
    companyName?: string;
    error?: string | null;
  },
  step?: RunStep,
): Promise<void> {
  const supabase = client();
  if (!supabase) return;

  const { data } = await supabase
    .from("runs")
    .select("steps")
    .eq("user_id", userId)
    .eq("id", runId)
    .maybeSingle();
  if (!data) return;

  const steps = asArray<RunStep>((data as { steps?: unknown } | null)?.steps);
  if (step) steps.push(step);

  const update: Record<string, unknown> = {
    steps,
    updated_at: new Date().toISOString(),
  };
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.companyId !== undefined) update.company_id = patch.companyId;
  if (patch.companyName !== undefined) update.company_name = patch.companyName;
  if (patch.error !== undefined) update.error = patch.error;

  await supabase.from("runs").update(update).eq("user_id", userId).eq("id", runId);
}

/** Appends a pipeline step to the run row, the way the file store does. */
export async function pushRunProgress(
  userId: string,
  runId: string,
  step: RunStep,
): Promise<void> {
  await updateRunRow(userId, runId, {}, step);
}
