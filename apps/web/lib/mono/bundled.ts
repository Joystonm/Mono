import type { CompanyRecord, ResearchRun } from "@mono/types";
import bundled from "./bundled.json";

/**
 * The research that ships with the repository.
 *
 * `seed/` and `data/` are real files on a laptop, but a deployment has no
 * writable filesystem — and no readable one either, outside the build. So the
 * build folds both directories into `bundled.json` (see
 * `scripts/bundle-data.mjs`) and this module reads them from there.
 *
 * The distinction between the two is kept: a record from `seed/` is a
 * sample and says so, a record from `data/` is research that really ran.
 */

/** The companies that ship with the repository. */
export function bundledCompanies(): CompanyRecord[] {
  return (bundled.companies ?? []) as CompanyRecord[];
}

/** The runs that ship with the repository. */
export function bundledRuns(): ResearchRun[] {
  return (bundled.runs ?? []) as ResearchRun[];
}

/** Two records are about the same company when their ids or domains agree. */
function sameCompany(left: CompanyRecord, right: CompanyRecord): boolean {
  const leftId = left.company.id?.trim().toLowerCase();
  const rightId = right.company.id?.trim().toLowerCase();
  if (leftId && rightId && leftId === rightId) return true;

  const leftDomain = left.company.domain?.trim().toLowerCase();
  const rightDomain = right.company.domain?.trim().toLowerCase();
  return Boolean(leftDomain && rightDomain && leftDomain === rightDomain);
}

/**
 * The companies of a deployment: what the account has researched, plus the
 * research that ships with the repository.
 *
 * A record the account owns always wins over the bundled one for the same
 * company, and a live record hides the sample for that company — the same
 * precedence the file store uses.
 */
export function mergeCompanies(own: CompanyRecord[]): CompanyRecord[] {
  const shipped = bundledCompanies();
  const live = [...own, ...shipped].filter((record) => !record.sample);

  const visible = shipped.filter((record) => {
    if (own.some((other) => sameCompany(other, record))) return false;
    if (record.sample && live.some((other) => sameCompany(other, record))) return false;
    return true;
  });

  return [...own, ...visible].sort((a, b) =>
    (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""),
  );
}

/** The runs of a deployment: the account's own, plus the shipped ones. */
export function mergeRuns(own: ResearchRun[]): ResearchRun[] {
  const shipped = bundledRuns().filter(
    (run) => !own.some((other) => other.id === run.id),
  );

  return [...own, ...shipped].sort((a, b) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );
}

/**
 * A company from the shipped research.
 *
 * A live record for the same company wins over the sample, which is the same
 * precedence the file store uses: the sample calls Ghost `ghost`, the real
 * run calls it `ghost.org`, and the domain is what says they are one company.
 */
export function findBundledCompany(id: string): CompanyRecord | null {
  const shipped = bundledCompanies();
  const direct = shipped.find((record) => record.company.id === id);
  if (!direct) return null;

  const domain = direct.company.domain?.trim().toLowerCase();
  const twin = domain
    ? shipped.find(
        (record) =>
          !record.sample && record.company.domain?.trim().toLowerCase() === domain,
      )
    : undefined;

  const record = twin ?? direct;
  return record.sample ? { ...record, sample: true } : record;
}

/** A run from the shipped research. */
export function findBundledRun(id: string): ResearchRun | null {
  return bundledRuns().find((run) => run.id === id) ?? null;
}
