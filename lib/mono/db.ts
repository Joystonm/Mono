import type { CompanyRecord, Contact, ResearchRun, RunStep } from "@mono/types";
import { mergeCompanyRecords } from "../../packages/mono-core/src/merge";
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
} from "../../packages/mono-core/src/rows";
import { adminClient } from "../supabase/admin";

/**
 * Mono's Postgres store.
 *
 * The same job the file store does in `store.ts`, against a database:
 * companies, contacts and runs. The row shapes mirror the domain types
 * one-for-one, so nothing above this file has to know that a database is
 * involved.
 *
 * The directory is shared: a company researched by one account is on file
 * for every account, so the company and contact reads do not filter on
 * `user_id`. The runs do — a run belongs to the account that started it.
 *
 * Reads and writes use the service-role client, which bypasses the
 * row-level security policies in `supabase/schema.sql`; those policies are
 * the second line of defence for anything that talks to Supabase directly,
 * not the only one.
 */

/* ── reads ──────────────────────────────────────────────────── */

/**
 * Every company on file, whoever researched it.
 *
 * Each account keeps its own copy of a company it researched, so the copies
 * are folded into one record here: the freshest profile wins and the
 * contacts of every copy are merged into one directory.
 */
export async function dbListCompanies(userId: string | null): Promise<CompanyRecord[]> {
  const supabase = adminClient();
  if (!supabase) return [];

  const { data: companyRows } = await supabase.from("companies").select("*");
  const rows = (companyRows ?? []) as CompanyRow[];

  // The directory is shared; the contacts in it are not. Only the reader's
  // own contacts come back.
  const { data: contactRows } = userId
    ? await supabase.from("contacts").select("*").eq("user_id", userId)
    : { data: [] };

  const byCompany = new Map<string, Contact[]>();
  for (const contact of (contactRows ?? []) as ContactRow[]) {
    const list = byCompany.get(contact.company_id) ?? [];
    list.push(rowToContact(contact));
    byCompany.set(contact.company_id, list);
  }

  return mergeCompanyRecords(
    rows.map((row) => ({
      company: rowToCompany(row),
      contacts: byCompany.get(row.id) ?? [],
      sample: row.sample || undefined,
      researchedBy: row.user_id ?? null,
    })),
  );
}

/** One company, whoever researched it. */
export async function dbReadCompany(
  id: string,
  userId: string | null,
): Promise<CompanyRecord | null> {
  const supabase = adminClient();
  if (!supabase) return null;

  const { data } = await supabase.from("companies").select("*");
  const rows = (data ?? []) as CompanyRow[];

  const direct = rows.find((row) => row.id === id);
  if (!direct) return null;

  const domain = direct.domain?.trim().toLowerCase();
  const twins = domain
    ? rows.filter((row) => row.domain?.trim().toLowerCase() === domain)
    : [];
  const group = [direct, ...twins.filter((row) => row.id !== direct.id)];

  const { data: contactRows } = userId
    ? await supabase
        .from("contacts")
        .select("*")
        .eq("user_id", userId)
        .in("company_id", group.map((row) => row.id))
    : { data: [] };

  const byCompany = new Map<string, Contact[]>();
  for (const contact of (contactRows ?? []) as ContactRow[]) {
    const list = byCompany.get(contact.company_id) ?? [];
    list.push(rowToContact(contact));
    byCompany.set(contact.company_id, list);
  }

  const merged = mergeCompanyRecords(
    group.map((row) => ({
      company: rowToCompany(row),
      contacts: byCompany.get(row.id) ?? [],
      sample: row.sample || undefined,
      researchedBy: row.user_id ?? null,
    })),
  );

  return merged[0] ?? null;
}

/** The contacts the account found, with the company they belong to. */
export async function dbListContacts(
  userId: string | null,
): Promise<{ contact: Contact; companyName: string; companyId: string }[]> {
  const supabase = adminClient();
  if (!supabase || !userId) return [];

  const { data } = await supabase
    .from("contacts")
    .select("*, companies(name)")
    .eq("user_id", userId);

  return ((data ?? []) as (ContactRow & { companies?: { name?: string } | null })[]).map((row) => ({
    contact: rowToContact(row),
    companyName: row.companies?.name ?? "",
    companyId: row.company_id,
  }));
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

/**
 * Removes research that has gone stale.
 *
 * A contact directory is only worth reading while it is current: people move
 * on, and an address that was right a year ago is worse than no address. So
 * research older than the freshness window is deleted, and the directory only
 * ever holds what is still worth sending email to.
 */
export async function dbPurgeExpired(
  ttlDays: number,
): Promise<{ companies: number; contacts: number; runs: number }> {
  const supabase = adminClient();
  const empty = { companies: 0, contacts: 0, runs: 0 };
  if (!supabase) return empty;

  const cutoff = new Date(Date.now() - ttlDays * 86_400_000).toISOString();

  const [{ data: companies }, { data: contacts }, { data: runs }] = await Promise.all([
    supabase.from("companies").delete().lt("updated_at", cutoff).select("id"),
    supabase.from("contacts").delete().lt("discovered_at", cutoff).select("id"),
    supabase.from("runs").delete().lt("created_at", cutoff).select("id"),
  ]);

  return {
    companies: companies?.length ?? 0,
    contacts: contacts?.length ?? 0,
    runs: runs?.length ?? 0,
  };
}
