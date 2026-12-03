import type { CompanyRecord, Contact } from "./types";

/**
 * Folding research together.
 *
 * Mono's directory is shared: a company researched by one account is on file
 * for every account, so nobody has to research it twice. That means the same
 * company can turn up in more than one place — the database and the shipped
 * dataset, or two accounts that both ran a scan — and the copies have to be
 * folded into one record that keeps the best of each.
 */

/**
 * Titles that mean "we did not find a title".
 *
 * A person read off a commit page has a name and an address but no job, so
 * the specialist gives them the plainest honest title it can. That is the
 * right thing to write down, but it must not overwrite a title that was read
 * off the company's own team page in an earlier run.
 */
const GENERIC_TITLES = new Set([
  "engineer",
  "software engineer",
  "developer",
  "employee",
  "team member",
  "staff member",
  "member",
  "worker",
  "unknown",
  "none",
  "n/a",
]);

/** The title worth keeping when two runs disagree. */
export function betterTitle(existing?: string, incoming?: string): string | undefined {
  if (!incoming) return existing;
  if (!existing) return incoming;
  const before = existing.trim().toLowerCase();
  const after = incoming.trim().toLowerCase();
  if (before === after) return incoming;
  if (GENERIC_TITLES.has(after) && !GENERIC_TITLES.has(before)) return existing;
  return incoming;
}

/**
 * Merge newly discovered contacts into a saved company, keeping the best data.
 *
 * A contact is the same person when the address is the same address, so the
 * merge is keyed on the email. The best title wins, the highest confidence
 * wins, and a confirmed address is never downgraded.
 */
export function mergeContacts(existing: Contact[], incoming: Contact[]): Contact[] {
  const byEmail = new Map<string, Contact>();
  for (const contact of existing) byEmail.set(contact.email.toLowerCase(), contact);

  for (const contact of incoming) {
    const key = contact.email.toLowerCase();
    const current = byEmail.get(key);
    if (!current) {
      byEmail.set(key, contact);
      continue;
    }
    byEmail.set(key, {
      ...current,
      ...Object.fromEntries(
        Object.entries(contact).filter(([, value]) => value !== undefined && value !== "" && value !== null),
      ),
      // A later run must not replace a title that was read off the company's
      // own pages with the placeholder a commit page can support.
      title: betterTitle(current.title, contact.title),
      // Never downgrade a confirmed address.
      confidence: Math.max(current.confidence ?? 0, contact.confidence ?? 0),
      verification:
        current.verification === "verified" || contact.verification === "verified"
          ? "verified"
          : (contact.verification ?? current.verification),
      signals: [...new Set([...(current.signals ?? []), ...(contact.signals ?? [])])],
      discoveredAt: current.discoveredAt ?? contact.discoveredAt,
    });
  }

  return [...byEmail.values()].sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
}

/** Two records are about the same company when their ids or domains agree. */
export function sameCompany(left: CompanyRecord, right: CompanyRecord): boolean {
  const leftId = left.company.id?.trim().toLowerCase();
  const rightId = right.company.id?.trim().toLowerCase();
  if (leftId && rightId && leftId === rightId) return true;

  const leftDomain = left.company.domain?.trim().toLowerCase();
  const rightDomain = right.company.domain?.trim().toLowerCase();
  return Boolean(leftDomain && rightDomain && leftDomain === rightDomain);
}

/**
 * The key a company is filed under.
 *
 * The domain is the company's actual identity: the sample dataset calls Ghost
 * `ghost` and a real run calls it `ghost.org`, but both are ghost.org.
 */
function companyKey(record: CompanyRecord): string {
  const domain = record.company.domain?.trim().toLowerCase();
  if (domain) return domain;
  return record.company.id?.trim().toLowerCase() || "unknown";
}

/**
 * One record per company.
 *
 * The profile comes from the freshest live copy, a sample only fills a gap,
 * and the contacts of every copy are merged into one directory. The result is
 * sorted freshest first, which is the order the dashboard wants.
 */
export function mergeCompanyRecords(records: CompanyRecord[]): CompanyRecord[] {
  const groups = new Map<string, CompanyRecord[]>();

  for (const record of records) {
    if (!record?.company) continue;
    const key = companyKey(record);
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }

  const merged: CompanyRecord[] = [];
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => {
      // A live record beats a sample, whatever their timestamps say.
      const live = Number(Boolean(b.sample)) - Number(Boolean(a.sample));
      if (live !== 0) return live;
      return (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? "");
    });
    const winner = sorted[0]!;

    merged.push({
      company: winner.company,
      contacts: mergeContacts([], group.flatMap((record) => record.contacts)),
      sample: group.every((record) => record.sample) ? true : undefined,
      researchedBy:
        winner.researchedBy ?? group.find((record) => record.researchedBy)?.researchedBy ?? null,
    });
  }

  return merged.sort((a, b) => (b.company.updatedAt ?? "").localeCompare(a.company.updatedAt ?? ""));
}
