import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CompanyRecord, ResearchRun } from "@mono/types";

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
 * The app itself lives in `apps/web`, so the root is the directory above it —
 * the one with `package.json` and a `data/` or `seed/` folder next to it.
 */
function isProjectRoot(candidate: string): boolean {
  if (!existsSync(join(candidate, "package.json"))) return false;
  return (
    existsSync(join(candidate, "apps", "web")) ||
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

/** The account's own research plus the research that ships with the repo. */
function liveCompanies(userId?: string | null): CompanyRecord[] {
  const own = readCompanyDir(companiesDir(userId));
  const shared = userId ? readCompanyDir(join(dataDir(), "companies")) : [];
  return [...own, ...shared];
}

export function listCompanies(userId?: string | null): CompanyRecord[] {
  const live = liveCompanies(userId);
  const samples = readCompanyDir(join(seedDir(), "companies"))
    .filter((record) => !isShadowed(record, live))
    .map((record) => ({ ...record, sample: true }));

  return [...live, ...samples].sort((a, b) =>
    (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""),
  );
}

export function readCompany(id: string, userId?: string | null): CompanyRecord | null {
  if (userId) {
    const own = readJson<CompanyRecord>(join(companiesDir(userId), `${id}.json`));
    if (own?.company) return own;
  }

  const live = readJson<CompanyRecord>(join(dataDir(), "companies", `${id}.json`));
  if (live?.company) return live;

  const sample = readJson<CompanyRecord>(join(seedDir(), "companies", `${id}.json`));
  if (!sample?.company) return null;

  // The company has been researched for real: show the live record, not the
  // sample it replaces.
  const shadow = liveCompanies(userId).find((record) => isShadowed(sample, [record]));
  if (shadow) return shadow;

  return { ...sample, sample: true };
}

export function listRuns(limit = 20, userId?: string | null): ResearchRun[] {
  const own = readRunDir(runsDir(userId));
  const shared = userId ? readRunDir(join(dataDir(), "runs")) : [];
  const live = [...own, ...shared];
  const liveIds = new Set(live.map((run) => run.id));
  const samples = readRunDir(join(seedDir(), "runs"))
    .filter((run) => !liveIds.has(run.id))
    .map((run) => ({ ...run, sample: true }));

  return [...live, ...samples]
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, limit);
}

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
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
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
  writeFileSync(temp, JSON.stringify(record, null, 2), "utf8");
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
