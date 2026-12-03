import type { Contact, VerificationStatus } from "@mono/types";

export interface ContactFilters {
  query?: string;
  department?: string;
  verification?: VerificationStatus | "all";
  pocOnly?: boolean;
  companyId?: string;
}

function haystack(contact: Contact): string {
  return [
    contact.name,
    contact.email,
    contact.title ?? "",
    contact.department ?? "",
    contact.location ?? "",
    contact.relevanceReason ?? "",
    contact.sourceNote ?? "",
  ]
    .join(" ")
    .toLowerCase();
}

export function filterContacts<T extends Contact>(contacts: T[], filters: ContactFilters): T[] {
  const query = filters.query?.trim().toLowerCase() ?? "";
  const department = filters.department?.trim().toLowerCase() ?? "";
  const verification = filters.verification && filters.verification !== "all" ? filters.verification : null;

  return contacts.filter((contact) => {
    if (query && !haystack(contact).includes(query)) return false;
    if (department && (contact.department ?? "").toLowerCase() !== department) return false;
    if (verification && contact.verification !== verification) return false;
    if (filters.pocOnly && !contact.pocRelevant) return false;
    if (filters.companyId && contact.companyId !== filters.companyId) return false;
    return true;
  });
}

export function departmentsOf(contacts: Contact[]): string[] {
  const seen = new Map<string, number>();
  for (const contact of contacts) {
    const department = contact.department?.trim();
    if (!department) continue;
    seen.set(department, (seen.get(department) ?? 0) + 1);
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}
