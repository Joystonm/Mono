import type { CompanyProfile, Contact } from "@mono/types";
import { asTimestamp } from "../../packages/mono-core/src/time";

const COLUMNS = [
  "Company",
  "Company website",
  "Name",
  "Title",
  "Department",
  "Email",
  "Verification",
  "Confidence",
  "Signals",
  "Point of contact",
  "Relevance score",
  "Relevance reason",
  "Location",
  "Job title",
  "Source URL",
  "Source note",
  "Discovered at",
  "Data source",
] as const;

function escapeCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function contactsToCsv(
  company: CompanyProfile,
  contacts: Contact[],
  sample = false,
): string {
  const rows = contacts.map((contact) =>
    [
      company.name,
      company.website,
      contact.name,
      contact.title ?? "",
      contact.department ?? "",
      contact.email,
      contact.verification,
      contact.confidence !== undefined ? `${Math.round(contact.confidence * 100)}%` : "",
      (contact.signals ?? []).join(" "),
      contact.pocRelevant ? "yes" : "no",
      contact.relevanceScore ?? "",
      contact.relevanceReason ?? "",
      contact.location ?? "",
      company.jobProfile?.title ?? "",
      contact.sourceUrl ?? "",
      contact.sourceNote ?? "",
      asTimestamp(contact.discoveredAt),
      sample ? "sample" : "research",
    ]
      .map(escapeCell)
      .join(","),
  );

  return [COLUMNS.join(","), ...rows].join("\r\n");
}

/** Same columns, but across every saved company. */
export function directoryToCsv(
  records: { company: CompanyProfile; contacts: Contact[]; sample?: boolean }[],
): string {
  const rows = records.flatMap(({ company, contacts, sample }) =>
    contacts.map((contact) =>
      [
        company.name,
        company.website,
        contact.name,
        contact.title ?? "",
        contact.department ?? "",
        contact.email,
        contact.verification,
        contact.confidence !== undefined ? `${Math.round(contact.confidence * 100)}%` : "",
        (contact.signals ?? []).join(" "),
        contact.pocRelevant ? "yes" : "no",
        contact.relevanceScore ?? "",
        contact.relevanceReason ?? "",
        contact.location ?? "",
        company.jobProfile?.title ?? "",
        contact.sourceUrl ?? "",
        contact.sourceNote ?? "",
        asTimestamp(contact.discoveredAt),
        sample ? "sample" : "research",
      ]
        .map(escapeCell)
        .join(","),
    ),
  );

  return [COLUMNS.join(","), ...rows].join("\r\n");
}
