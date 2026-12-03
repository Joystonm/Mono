import type { CompanyRecord, Contact, ResearchRun, RunStep } from "@mono/types";
import {
  asArray,
  asObject,
  asString,
  companyToRow,
  contactToRow,
  rowToCompany,
  rowToContact,
  rowToRun,
  runToRow,
  type CompanyRow,
  type ContactRow,
  type RunRow,
} from "../../../../packages/mono-core/src/rows";
import { adminClient } from "../supabase/admin";

/**
 * Mono's Postgres store.
 *
 * The same job the file store does in `store.ts`, against a database:
 * companies, contacts and runs, each row owned by the user who asked for
 * the research. The row shapes mirror the domain types one-for-one, so
 * nothing above this file has to know that a database is involved.
 *
 * Reads and writes use the service-role client and always filter on
 * `user_id`: the row-level security policies in `supabase/schema.sql` are
 * the second line of defence, not the only one.
 */

/* ── reads ──────────────────────────────────────────────────── */

/**
 * A live record replaces the sample record for the same company.
 *
 * The bundled sample calls Ghost `ghost` while a real run calls it
 * `ghost.org`, but they agree on the domain — the company's actual
 * identity — so the domain is what decides.
 */
function isShadowed(row: CompanyRow, live: CompanyRow[]): boolean {
  const domain = row.domain?.trim().toLowerCase();
  const id = row.id?.trim().toLowerCase();
  return live.some((other) => {
    if (id && other.id?.trim().toLowerCase() === id) return true;
    return Boolean(domain) && other.domain?.trim().toLowerCase() === domain;
  });
}

export async function dbListCompanies(userId: string): Promise<CompanyRecord[]> {
  const supabase = adminClient();
  if (!supabase) return [];

  const [{ data: companyRows }, { data: contactRows }] = await Promise.all([
    supabase.from("companies").select("*").eq("user_id", userId),
    supabase.from("contacts").select("*").eq("user_id", userId),
  ]);

  const rows = (companyRows ?? []) as CompanyRow[];
  const live = rows.filter((row) => !row.sample);
  const contacts = (contactRows ?? []) as ContactRow[];

  const byCompany = new Map<string, Contact[]>();
  for (const contact of contacts) {
    const list = byCompany.get(contact.company_id) ?? [];
    list.push(rowToContact(contact));
    byCompany.set(contact.company_id, list);
  }

  return rows
    .filter((row) => !row.sample || !isShadowed(row, live))
    .map((row) => ({
      company: rowToCompany(row),
      contacts: byCompany.get(row.id) ?? [],
      sample: row.sample || undefined,
    }))
    .sort((a, b) => (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""));
}

export async function dbReadCompany(userId: string, id: string): Promise<CompanyRecord | null> {
  const supabase = adminClient();
  if (!supabase) return null;

  const { data } = await supabase.from("companies").select("*").eq("user_id", userId);
  const rows = (data ?? []) as CompanyRow[];

  const direct = rows.find((row) => row.id === id);
  const domain = direct?.domain?.trim().toLowerCase();
  const twin = domain
    ? rows.find((row) => row.domain?.trim().toLowerCase() === domain && !row.sample)
    : undefined;
  const row = twin ?? direct;
  if (!row) return null;

  const { data: contactRows } = await supabase
    .from("contacts")
    .select("*")
    .eq("user_id", userId)
    .eq("company_id", row.id);

  return {
    company: rowToCompany(row),
    contacts: ((contactRows ?? []) as ContactRow[]).map(rowToContact),
    sample: row.sample || undefined,
  };
}

export async function dbListRuns(userId: string, limit = 20): Promise<ResearchRun[]> {
  const supabase = adminClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("runs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  return ((data ?? []) as RunRow[]).map(rowToRun);
}

export async function dbReadRun(userId: string, id: string): Promise<ResearchRun | null> {
  const supabase = adminClient();
  if (!supabase) return null;

  const { data } = await supabase.from("runs").select("*").eq("user_id", userId).eq("id", id).maybeSingle();
  return data ? rowToRun(data as RunRow) : null;
}

/** Every run that is still going, across every user. Used by the watchdog. */
export async function dbListActiveRuns(): Promise<ResearchRun[]> {
  const supabase = adminClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("runs")
    .select("*")
    .in("status", ["running", "queued"])
    .order("created_at", { ascending: false })
    .limit(50);

  return ((data ?? []) as RunRow[]).map(rowToRun);
}

/* ── writes ─────────────────────────────────────────────────── */

export async function dbWriteRun(userId: string, run: ResearchRun): Promise<void> {
  const supabase = adminClient();
  if (!supabase) return;
  await supabase.from("runs").upsert(runToRow(run, userId), { onConflict: "user_id,id" });
}

export async function dbSaveCompany(userId: string, record: CompanyRecord): Promise<void> {
  const supabase = adminClient();
  if (!supabase) return;

  const sample = record.sample ?? false;
  await supabase
    .from("companies")
    .upsert(companyToRow(record.company, userId, sample), { onConflict: "user_id,id" });

  // The agent merges before it saves, so replacing the company's contacts
  // wholesale keeps the row set exactly what was researched.
  await supabase.from("contacts").delete().eq("user_id", userId).eq("company_id", record.company.id);
  if (record.contacts.length > 0) {
    await supabase
      .from("contacts")
      .insert(record.contacts.map((contact) => contactToRow(contact, userId, sample)));
  }
}

/** Appends a pipeline step to a run, the way `record_progress` does on disk. */
export async function dbPushRunStep(userId: string, runId: string, step: RunStep): Promise<void> {
  const supabase = adminClient();
  if (!supabase) return;

  const { data } = await supabase
    .from("runs")
    .select("steps")
    .eq("user_id", userId)
    .eq("id", runId)
    .maybeSingle();

  const steps = asArray<RunStep>((data as { steps?: unknown } | null)?.steps);
  steps.push(step);

  await supabase
    .from("runs")
    .update({ steps, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", runId);
}

export { asArray, asObject, asString };
