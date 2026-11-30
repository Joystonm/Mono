import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CompanyRecord, ResearchRun } from "@mono/types";

/**
 * Read-side access to the store the eve agent writes to.
 *
 * The agent persists research as plain JSON under `data/`, so the dashboard
 * reads exactly what the agent found — no second source of truth, no cache.
 */

function findRoot(): string {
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

function readJson<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function listCompanies(): CompanyRecord[] {
  const dir = join(dataDir(), "companies");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<CompanyRecord>(join(dir, file)))
    .filter((record): record is CompanyRecord => Boolean(record?.company))
    .sort((a, b) => (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""));
}

export function readCompany(id: string): CompanyRecord | null {
  return readJson<CompanyRecord>(join(dataDir(), "companies", `${id}.json`));
}

export function listRuns(limit = 20): ResearchRun[] {
  const dir = join(dataDir(), "runs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson<ResearchRun>(join(dir, file)))
    .filter((run): run is ResearchRun => Boolean(run))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, limit);
}

export function readRun(id: string): ResearchRun | null {
  return readJson<ResearchRun>(join(dataDir(), "runs", `${id}.json`));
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
