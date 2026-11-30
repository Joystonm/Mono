import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CompanyRecord, ResearchRun } from "@mono/types";

/**
 * Read-side access to the store the eve agent writes to.
 *
 * The agent persists research as plain JSON under `data/`, so the dashboard
 * reads exactly what the agent found — no second source of truth, no cache.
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
    if (existsSync(join(candidate, "agent")) && existsSync(join(candidate, "package.json"))) {
      return candidate;
    }
  }
  return process.cwd();
}

export function dataDir(): string {
  const override = process.env.MONO_DATA_DIR?.trim();
  return override ? override : join(findRoot(), "data");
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
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<CompanyRecord>(join(dir, file)))
    .filter((record): record is CompanyRecord => Boolean(record?.company));
}

function readRunDir(dir: string): ResearchRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<ResearchRun>(join(dir, file)))
    .filter((run): run is ResearchRun => Boolean(run));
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

export function listCompanies(): CompanyRecord[] {
  const live = readCompanyDir(join(dataDir(), "companies"));
  const samples = readCompanyDir(join(seedDir(), "companies"))
    .filter((record) => !isShadowed(record, live))
    .map((record) => ({ ...record, sample: true }));

  return [...live, ...samples].sort((a, b) =>
    (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""),
  );
}

export function readCompany(id: string): CompanyRecord | null {
  const live = readJson<CompanyRecord>(join(dataDir(), "companies", `${id}.json`));
  if (live?.company) return live;

  const sample = readJson<CompanyRecord>(join(seedDir(), "companies", `${id}.json`));
  if (!sample?.company) return null;

  // The company has been researched for real: show the live record, not the
  // sample it replaces.
  const shadow = readCompanyDir(join(dataDir(), "companies")).find((record) =>
    isShadowed(sample, [record]),
  );
  if (shadow) return shadow;

  return { ...sample, sample: true };
}

export function listRuns(limit = 20): ResearchRun[] {
  const live = readRunDir(join(dataDir(), "runs"));
  const liveIds = new Set(live.map((run) => run.id));
  const samples = readRunDir(join(seedDir(), "runs"))
    .filter((run) => !liveIds.has(run.id))
    .map((run) => ({ ...run, sample: true }));

  return [...live, ...samples]
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, limit);
}

export function readRun(id: string): ResearchRun | null {
  const live = readJson<ResearchRun>(join(dataDir(), "runs", `${id}.json`));
  if (live) return live;

  const sample = readJson<ResearchRun>(join(seedDir(), "runs", `${id}.json`));
  return sample ? { ...sample, sample: true } : null;
}

/** The dashboard creates the run record; the agent updates it as it works. */
export function writeRun(run: ResearchRun): void {
  const dir = join(dataDir(), "runs");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${run.id}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(run, null, 2), "utf8");
  renameSync(temp, file);
}
