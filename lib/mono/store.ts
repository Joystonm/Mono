import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import type { CompanyRecord, Contact, ResearchRun } from "@mono/types";
import { mergeCompanyRecords } from "../../packages/mono-core/src/merge";
import { byNewest } from "../../packages/mono-core/src/time";

/**
 * Read-side access to the store the research pipeline writes to.
 *
 * The pipeline persists research as plain JSON under `data/`, so the dashboard
 * reads exactly what the research found — no second source of truth, no cache.
 *
 * There are two tiers:
 *
 * - `data/` — the research that ships with the repository. It belongs to the
 *   workspace and everybody sees it.
 * - `data/accounts/<id>/` — what one account produced itself. Nobody else
 *   sees it, and nothing is ever written to the shared tier on their behalf.
 */

export function findRoot(): string {
  const override = process.env.MONO_ROOT?.trim();
  const candidates = [
    override,
    process.env.MONO_DATA_DIR ? resolve(process.env.MONO_DATA_DIR, "..") : undefined,
    process.cwd(),
    // `turbopackIgnore` keeps the bundler from tracing the whole project for
    // these parent-directory lookups — they only exist to find `data/`.
    resolve(/*turbopackIgnore: true*/ process.cwd(), ".."),
    resolve(/*turbopackIgnore: true*/ process.cwd(), "../.."),
    resolve(/*turbopackIgnore: true*/ process.cwd(), "../../.."),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (isProjectRoot(candidate)) return candidate;
  }
  return process.cwd();
}

/**
 * The project root: the directory that holds the app and the data.
 *
 * The app lives at the root, so the root is the one with `package.json` and a
 * `data/` or `seed/` folder next to it.
 */
function isProjectRoot(candidate: string): boolean {
  if (!existsSync(join(candidate, "package.json"))) return false;
  return (
    existsSync(join(candidate, "app")) ||
    existsSync(join(candidate, "data")) ||
    existsSync(join(candidate, "seed"))
  );
}

export function dataDir(): string {
  const override = process.env.MONO_DATA_DIR?.trim();
  return override ? override : join(findRoot(), "data");
}

/** Where one account's own research lives, or null for the shared tier. */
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

/**
 * Bundled sample dataset.
 *
 * `seed/` ships with the repository so a fresh clone shows a working
 * dashboard instead of empty states. It is never presented as research: the
 * rows are tagged `sample: true` and labelled as such in the UI. A live run
 * writes to `data/` and always takes precedence over a sample record.
 */
function seedDir(): string {
  return join(findRoot(), "seed");
}

function readJson<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function readCompanyDir(dir: string): CompanyRecord[] {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => readJson<CompanyRecord>(join(dir, file)))
      .filter((record): record is CompanyRecord => Boolean(record?.company));
  } catch {
    // A directory that cannot be read is an empty directory, not a crash.
    return [];
  }
}

function readRunDir(dir: string): ResearchRun[] {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => readJson<ResearchRun>(join(dir, file)))
      .filter((run): run is ResearchRun => Boolean(run));
  } catch {
    return [];
  }
}

/**
 * A live record replaces the sample record for the same company.
 *
 * The sample rows and a research run do not agree on the record id — the
 * seed calls Ghost `ghost`, a run calls it `ghost.org` — but they agree on
 * the domain, which is the company's actual identity. Match on both so a
 * live run always supersedes its sample.
 */
function isShadowed(sample: CompanyRecord, live: CompanyRecord[]): boolean {
  const id = sample.company.id?.trim().toLowerCase();
  const domain = sample.company.domain?.trim().toLowerCase();
  return live.some((record) => {
    if (id && record.company.id?.trim().toLowerCase() === id) return true;
    return Boolean(domain) && record.company.domain?.trim().toLowerCase() === domain;
  });
}

/**
 * The accounts that have research on this machine.
 */
function accountIds(): string[] {
  const root = join(dataDir(), "accounts");
  if (!existsSync(root)) return [];
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    // A machine without readable account directories still has the shared tier.
    return [];
  }
}

/**
 * Every company on file, whoever researched it.
 *
 * The directory is shared: a company one account researched is on file for
 * every account, so all the tiers are read and the copies of the same company
 * are folded into one record.
 *
 * The contacts are not shared. The shared tier — the research that ships
 * with the repository — is published, so its contacts are on file with the
 * company for everybody. The contacts an account found are its own: another
 * account's tier contributes the profile, and nothing else.
 */
function liveCompanies(viewerId?: string | null): CompanyRecord[] {
  const shared = readCompanyDir(join(dataDir(), "companies"));

  const own = viewerId
    ? readCompanyDir(join(dataDir(), "accounts", viewerId, "companies")).map((record) => ({
        ...record,
        researchedBy: record.researchedBy ?? viewerId,
      }))
    : [];

  const others = accountIds()
    .filter((account) => account !== viewerId)
    .flatMap((account) =>
      readCompanyDir(join(dataDir(), "accounts", account, "companies")).map((record) => ({
        ...record,
        // The profile is shared; the people found for it are not.
        contacts: [],
        // The account a record came from is attribution: whose research this
        // is, not who may see it.
        researchedBy: record.researchedBy ?? account,
      })),
    );

  return mergeCompanyRecords([...shared, ...own, ...others]);
}

export function listCompanies(userId?: string | null): CompanyRecord[] {
  const live = liveCompanies(userId);
  const samples = readCompanyDir(join(seedDir(), "companies"))
    .filter((record) => !isShadowed(record, live))
    .map((record) => ({ ...record, sample: true }));

  return mergeCompanyRecords([...live, ...samples]);
}

export function readCompany(id: string, userId?: string | null): CompanyRecord | null {
  const live = liveCompanies(userId);
  const direct = live.find((record) => record.company.id === id);
  if (direct) return direct;

  const sample = readJson<CompanyRecord>(join(seedDir(), "companies", `${id}.json`));
  if (!sample?.company) return null;

  // The company has been researched for real: show the live record, not the
  // sample it replaces.
  const shadow = live.find((record) => isShadowed(sample, [record]));
  if (shadow) return shadow;

  return { ...sample, sample: true };
}

/**
 * The account's own record for a company.
 *
 * The shared directory is not read here: the profile is shared, but the
 * people found for a company belong to the account that found them, and a
 * research run merges only with the account's own contacts.
 */
export function readOwnCompany(
  id: string,
  userId?: string | null,
): CompanyRecord | null {
  const dir = userId ? companiesDir(userId) : join(dataDir(), "companies");
  return readJson<CompanyRecord>(join(dir, `${id}.json`));
}

/**
 * The contacts the account found, with the company they belong to.
 *
 * The account's own tier only: the published contacts are on the company
 * pages, and this is the list the account is going to email.
 */
export function listContacts(
  userId?: string | null,
): { contact: Contact; companyName: string; companyId: string }[] {
  if (!userId) return [];

  return readCompanyDir(companiesDir(userId)).flatMap((record) =>
    record.contacts.map((contact) => ({
      contact,
      companyName: record.company.name,
      companyId: record.company.id,
    })),
  );
}

/**
 * The account's own runs.
 *
 * A run is a private work log: it belongs to the account that started it.
 * The runs that ship with the repository are not shown to anybody.
 */
export function listRuns(limit = 20, userId?: string | null): ResearchRun[] {
  if (!userId) return [];

  return readRunDir(runsDir(userId))
    .sort((a, b) => byNewest(a.createdAt, b.createdAt))
    .slice(0, limit);
}

/** One of the account's own runs, for the dashboard. */
export function readOwnRun(id: string, userId?: string | null): ResearchRun | null {
  if (!userId) return null;
  return readJson<ResearchRun>(join(runsDir(userId), `${id}.json`));
}

/**
 * A run from anywhere on this machine.
 *
 * The research pipeline reads its own run this way, so it also finds the runs
 * in the shared workspace tier — the ones made before there were accounts.
 */
export function readRun(id: string, userId?: string | null): ResearchRun | null {
  if (userId) {
    const own = readJson<ResearchRun>(join(runsDir(userId), `${id}.json`));
    if (own) return own;
  }

  const live = readJson<ResearchRun>(join(dataDir(), "runs", `${id}.json`));
  if (live) return live;

  const sample = readJson<ResearchRun>(join(seedDir(), "runs", `${id}.json`));
  return sample ? { ...sample, sample: true } : null;
}

/**
 * Every run on this machine, across every account.
 *
 * The watchdog watches runs it does not own: a run that goes quiet has to be
 * rescued whichever account started it.
 */
export function listAllRuns(limit = 50): ResearchRun[] {
  const dirs = [join(dataDir(), "runs")];
  const accounts = join(dataDir(), "accounts");
  if (existsSync(accounts)) {
    try {
      for (const entry of readdirSync(accounts, { withFileTypes: true })) {
        if (entry.isDirectory()) dirs.push(join(accounts, entry.name, "runs"));
      }
    } catch {
      // A machine without readable account directories still has the shared tier.
    }
  }

  return dirs
    .flatMap(readRunDir)
    .sort((a, b) => byNewest(a.createdAt, b.createdAt))
    .slice(0, limit);
}

/**
 * Writes a company record.
 *
 * The research pipeline is the writer: it merges the contacts it found into
 * the record that already exists and writes the result back.
 */
export function writeCompany(record: CompanyRecord, userId?: string | null): void {
  const dir = companiesDir(userId);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${record.company.id}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  // The account that researched the company is recorded with it, so the
  // shared directory can say whose research this is.
  const payload = userId ? { ...record, researchedBy: record.researchedBy ?? userId } : record;
  writeFileSync(temp, JSON.stringify(payload, null, 2), "utf8");
  renameSync(temp, file);
}

/** The dashboard creates the run record; the agent updates it as it works. */
export function writeRun(run: ResearchRun, userId?: string | null): void {
  const dir = runsDir(userId ?? run.userId ?? null);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${run.id}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(run, null, 2), "utf8");
  renameSync(temp, file);
}

/**
 * Removes research that has gone stale.
 *
 * A contact directory is only worth reading while it is current: people move
 * on, and an address that was right a year ago is worse than no address. So
 * research older than the freshness window is deleted.
 *
 * The shared tier is left alone — it holds the research that ships with the
 * repository, which is evidence rather than a live directory.
 */
export function purgeExpired(ttlDays: number): { companies: number; runs: number } {
  const cutoff = Date.now() - ttlDays * 86_400_000;
  let companies = 0;
  let runs = 0;

  for (const account of accountIds()) {
    const base = join(dataDir(), "accounts", account);
    companies += purgeDir(join(base, "companies"), cutoff);
    runs += purgeDir(join(base, "runs"), cutoff);
  }

  return { companies, runs };
}

/** Deletes the records in a directory that are older than the cutoff. */
function purgeDir(dir: string, cutoff: number): number {
  if (!existsSync(dir)) return 0;
  let removed = 0;

  try {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const path = join(dir, file);
      const record = readJson<{ updatedAt?: string; createdAt?: string }>(path);
      const at = record?.updatedAt ?? record?.createdAt;
      if (!at) continue;
      if (new Date(at).getTime() < cutoff) {
        unlinkSync(path);
        removed += 1;
      }
    }
  } catch {
    // A directory that cannot be pruned is left as it is.
  }

  return removed;
}
