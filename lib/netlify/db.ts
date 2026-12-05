import type { CompanyRecord, Contact, ResearchRun } from "@mono/types";
import { mergeCompanyRecords } from "../../packages/mono-core/src/merge";
import {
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

/**
 * Mono's research, in Netlify Database.
 *
 * Netlify Database is Postgres, so this is the same job the Supabase store
 * does (`lib/mono/db.ts`), written in plain SQL. The row shapes are the ones
 * in `packages/mono-core/src/rows`, one for one, so nothing above this file
 * knows that a database is involved.
 *
 * The directory of companies is shared. A company researched by one account is
 * on file for every account — there is one row per company, and `user_id` says
 * whose research is on file rather than who may see it.
 *
 * The contacts and the runs are not shared. A contact is one row per account:
 * the people found for a company belong to the account whose research found
 * them. A run belongs to the account that started it.
 *
 * The client is loaded on demand: `@netlify/database` is only needed on a
 * deployment that has a database attached, and a laptop running `npm run dev`
 * never loads it at all.
 */

/** The bit of `pg.Pool` this file uses. */
interface Pool {
  query<T = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

let poolPromise: Promise<Pool> | null = null;

async function pool(): Promise<Pool> {
  if (!poolPromise) {
    poolPromise = import("@netlify/database").then(({ getDatabase }) => {
      const database = getDatabase({ connectionString: process.env.NETLIFY_DB_URL });
      return database.pool as unknown as Pool;
    });
  }
  return poolPromise;
}

/** Runs a statement and returns its rows. */
export async function dbQuery<T = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = await pool();
  const result = await client.query<T>(text, values);
  return result.rows;
}

/* ── reads ──────────────────────────────────────────────────── */

/**
 * The contacts of a set of companies, keyed by the company they belong to.
 *
 * Only the account's own contacts come back: the directory is shared, the
 * people found for a company are the output of one account's research.
 */
async function contactsByCompany(
  companyIds: string[],
  userId: string | null,
): Promise<Map<string, Contact[]>> {
  const byCompany = new Map<string, Contact[]>();
  if (companyIds.length === 0 || !userId) return byCompany;

  const contactRows = await dbQuery<ContactRow>(
    "select * from contacts where company_id = any($1) and user_id = $2",
    [companyIds, userId],
  );

  for (const contact of contactRows) {
    const list = byCompany.get(contact.company_id) ?? [];
    list.push(rowToContact(contact));
    byCompany.set(contact.company_id, list);
  }
  return byCompany;
}

/**
 * Every company on file, whoever researched it.
 *
 * One row per company, so the list is the directory: a company that one
 * account researched is here for all of them. The contacts that come with it
 * are the ones the reader found themselves.
 */
export async function dbListCompanies(userId: string | null): Promise<CompanyRecord[]> {
  const companyRows = await dbQuery<CompanyRow>("select * from companies");
  const byCompany = await contactsByCompany(
    companyRows.map((row) => row.id),
    userId,
  );

  return mergeCompanyRecords(
    companyRows.map((row) => ({
      company: rowToCompany(row),
      contacts: byCompany.get(row.id) ?? [],
      sample: row.sample || undefined,
      researchedBy: row.user_id ?? null,
    })),
  );
}

/**
 * One company, whoever researched it.
 *
 * The id is the domain, and the shipped dataset may file the same company
 * under a different id — the sample calls Ghost `ghost`, a real run calls it
 * `ghost.org` — so the copies for the same domain are folded together.
 */
export async function dbReadCompany(
  id: string,
  userId: string | null,
): Promise<CompanyRecord | null> {
  const direct = await dbQuery<CompanyRow>("select * from companies where id = $1", [id]);
  if (direct.length === 0) return null;

  const domain = direct[0]!.domain?.trim().toLowerCase();
  const twins = domain
    ? await dbQuery<CompanyRow>("select * from companies where lower(domain) = $1", [domain])
    : [];

  const rows = [
    ...direct,
    ...twins.filter((row) => !direct.some((other) => other.id === row.id)),
  ];

  const byCompany = await contactsByCompany(
    rows.map((row) => row.id),
    userId,
  );

  const merged = mergeCompanyRecords(
    rows.map((row) => ({
      company: rowToCompany(row),
      contacts: byCompany.get(row.id) ?? [],
      sample: row.sample || undefined,
      researchedBy: row.user_id ?? null,
    })),
  );

  return merged[0] ?? null;
}

/**
 * The contacts the account found, with the company they belong to.
 *
 * This is the account's own directory: what it researched, what it can filter
 * and what it can export.
 */
export async function dbListContacts(
  userId: string | null,
): Promise<{ contact: Contact; companyName: string; companyId: string }[]> {
  if (!userId) return [];

  const rows = await dbQuery<ContactRow & { company_name: string | null }>(
    `select c.*, co.name as company_name
       from contacts c
       left join companies co on co.id = c.company_id
      where c.user_id = $1
      order by c.relevance_score desc nulls last, c.name`,
    [userId],
  );

  return rows.map((row) => ({
    contact: rowToContact(row),
    companyName: row.company_name ?? "",
    companyId: row.company_id,
  }));
}

export async function dbListRuns(userId: string, limit = 20): Promise<ResearchRun[]> {
  const rows = await dbQuery<RunRow>(
    "select * from runs where user_id = $1 order by created_at desc limit $2",
    [userId, limit],
  );
  return rows.map(rowToRun);
}

export async function dbReadRun(userId: string, id: string): Promise<ResearchRun | null> {
  const rows = await dbQuery<RunRow>(
    "select * from runs where user_id = $1 and id = $2 limit 1",
    [userId, id],
  );
  return rows[0] ? rowToRun(rows[0]) : null;
}

/** Every run that is still going, across every account. Used by the watchdog. */
export async function dbListActiveRuns(): Promise<ResearchRun[]> {
  const rows = await dbQuery<RunRow>(
    "select * from runs where status in ('running', 'queued') order by created_at desc limit 50",
  );
  return rows.map(rowToRun);
}

/* ── writes ─────────────────────────────────────────────────── */

export async function dbWriteRun(userId: string, run: ResearchRun): Promise<void> {
  const row = runToRow(run, userId);
  await dbQuery(
    `insert into runs (id, user_id, session_id, job_url, job_path, company_url, company_id,
                       company_name, status, error, steps, sample, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14)
     on conflict (user_id, id) do update set
       status = excluded.status,
       error = excluded.error,
       steps = excluded.steps,
       company_id = excluded.company_id,
       company_name = excluded.company_name,
       updated_at = excluded.updated_at`,
    [
      row.id,
      row.user_id,
      row.session_id,
      row.job_url,
      row.job_path,
      row.company_url,
      row.company_id,
      row.company_name,
      row.status,
      row.error,
      JSON.stringify(row.steps ?? []),
      row.sample,
      row.created_at,
      row.updated_at,
    ],
  );
}

/**
 * Writes the company and its contacts.
 *
 * There is one row per company, so a second account researching the same
 * company refreshes it rather than adding a copy — which is what keeps the
 * shared directory fresh rather than full of near-duplicates.
 *
 * The contacts are the exception: they belong to the account that found them,
 * so each account keeps its own set for the company and nobody else's set is
 * touched.
 */
export async function dbSaveCompany(userId: string | null, record: CompanyRecord): Promise<void> {
  const sample = record.sample ?? false;
  const row = companyToRow(record.company, userId, sample);

  await dbQuery(
    `insert into companies (user_id, id, name, website, domain, description, industry,
                            employee_count, headquarters, founded, funding, products, tech_stack,
                            hiring_team, news, job_profile, summary, notes, sources, sample,
                            created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14::jsonb,
             $15::jsonb, $16::jsonb, $17, $18, $19::jsonb, $20, $21, $22)
     on conflict (id) do update set
       user_id = excluded.user_id,
       name = excluded.name,
       website = excluded.website,
       domain = excluded.domain,
       description = excluded.description,
       industry = excluded.industry,
       employee_count = excluded.employee_count,
       headquarters = excluded.headquarters,
       founded = excluded.founded,
       funding = excluded.funding,
       products = excluded.products,
       tech_stack = excluded.tech_stack,
       hiring_team = excluded.hiring_team,
       news = excluded.news,
       job_profile = excluded.job_profile,
       summary = excluded.summary,
       notes = excluded.notes,
       sources = excluded.sources,
       sample = excluded.sample,
       updated_at = excluded.updated_at`,
    [
      row.user_id,
      row.id,
      row.name,
      row.website,
      row.domain,
      row.description,
      row.industry,
      row.employee_count,
      row.headquarters,
      row.founded,
      row.funding,
      JSON.stringify(row.products ?? []),
      JSON.stringify(row.tech_stack ?? []),
      JSON.stringify(row.hiring_team ?? []),
      JSON.stringify(row.news ?? []),
      row.job_profile ? JSON.stringify(row.job_profile) : null,
      row.summary,
      row.notes,
      JSON.stringify(row.sources ?? []),
      row.sample,
      row.created_at,
      row.updated_at,
    ],
  );

  // A contact belongs to the account that found it, so without an owner there
  // is nowhere to put it.
  if (!userId) return;

  // The pipeline merges before it saves, so replacing this account's contacts
  // for the company keeps the row set exactly what was researched.
  await dbQuery("delete from contacts where company_id = $1 and user_id = $2", [
    record.company.id,
    userId,
  ]);

  for (const contact of record.contacts) {
    const contactRow = contactToRow(contact, userId, sample);
    await dbQuery(
      `insert into contacts (user_id, id, company_id, name, title, email, department, location,
                             linkedin, source_url, source_note, verification, confidence, signals,
                             poc_relevant, relevance_score, relevance_reason, sample, discovered_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17,
               $18, $19)
       on conflict (user_id, id) do update set
         company_id = excluded.company_id,
         name = excluded.name,
         title = excluded.title,
         email = excluded.email,
         department = excluded.department,
         location = excluded.location,
         linkedin = excluded.linkedin,
         source_url = excluded.source_url,
         source_note = excluded.source_note,
         verification = excluded.verification,
         confidence = excluded.confidence,
         signals = excluded.signals,
         poc_relevant = excluded.poc_relevant,
         relevance_score = excluded.relevance_score,
         relevance_reason = excluded.relevance_reason,
         sample = excluded.sample,
         discovered_at = excluded.discovered_at`,
      [
        contactRow.user_id,
        contactRow.id,
        contactRow.company_id,
        contactRow.name,
        contactRow.title,
        contactRow.email,
        contactRow.department,
        contactRow.location,
        contactRow.linkedin,
        contactRow.source_url,
        contactRow.source_note,
        contactRow.verification,
        contactRow.confidence,
        JSON.stringify(contactRow.signals ?? []),
        contactRow.poc_relevant,
        contactRow.relevance_score,
        contactRow.relevance_reason,
        contactRow.sample,
        contactRow.discovered_at,
      ],
    );
  }
}

/* ── freshness ──────────────────────────────────────────────── */

/**
 * Removes research that has gone stale.
 *
 * A contact directory is only worth reading while it is current: people move
 * on, and an address that was right a year ago is worse than no address. So
 * research older than the freshness window is deleted, and the directory only
 * ever holds what is still worth sending email to.
 */
export async function dbPurgeExpired(ttlDays: number): Promise<{ companies: number; contacts: number; runs: number }> {
  const cutoff = new Date(Date.now() - ttlDays * 86_400_000).toISOString();

  const contacts = await dbQuery<{ id: string }>(
    "delete from contacts where company_id in (select id from companies where updated_at < $1)",
    [cutoff],
  );

  const companies = await dbQuery<{ id: string }>(
    "delete from companies where updated_at < $1",
    [cutoff],
  );

  const runs = await dbQuery<{ id: string }>(
    "delete from runs where created_at < $1",
    [cutoff],
  );

  return {
    companies: companies.length,
    contacts: contacts.length,
    runs: runs.length,
  };
}
