import type { CompanyRecord } from "@mono/types";
import { mergeContacts } from "../../packages/mono-core/src/merge";
import { byNewest } from "../../packages/mono-core/src/time";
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
 *
 * Only the companies are read. The runs that ship with the repository are a
 * private work log — a run belongs to the account that started it — so they
 * are not published to every visitor.
 */

/** The companies that ship with the repository. */
export function bundledCompanies(): CompanyRecord[] {
  return (bundled.companies ?? []) as CompanyRecord[];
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
 * The shipped research is published: its companies, and the people found with
 * them, are on file for every account — that is the directory nobody has to
 * research twice. A live record supersedes the shipped *profile* for the same
 * company, because the facts are fresher, but the published contacts stay:
 * they were found, they carry their sources, and they belong to the company
 * rather than to whoever ran the scan.
 */
export function mergeCompanies(own: CompanyRecord[]): CompanyRecord[] {
  const shipped = bundledCompanies();
  const live = [...own, ...shipped].filter((record) => !record.sample);

  const records = own.map((record) => {
    const published = shipped.find((other) => sameCompany(other, record));
    if (!published) return record;
    // Where the two describe the same person, the live contact wins.
    return { ...record, contacts: mergeContacts(published.contacts, record.contacts) };
  });

  const visible = shipped.filter((record) => {
    if (own.some((other) => sameCompany(other, record))) return false;
    if (record.sample && live.some((other) => sameCompany(other, record))) return false;
    return true;
  });

  return [...records, ...visible].sort((a, b) =>
    byNewest(a.company.updatedAt, b.company.updatedAt),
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