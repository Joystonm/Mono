import { NextResponse } from "next/server";
import type { CompanyProfile, Contact, VerificationStatus } from "@mono/types";
import { authorize } from "@/lib/auth/user";
import { departmentsOf, filterContacts } from "@/lib/mono/filter";
import { directoryToCsv } from "@/lib/mono/csv";
import { listCompanies, listContacts } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The contacts this account found, across the companies it researched. */
export async function GET(request: Request) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const url = new URL(request.url);
  const verification = (url.searchParams.get("verification") ?? "all") as VerificationStatus | "all";
  const companyId = url.searchParams.get("company") ?? undefined;

  // The account's own contacts: the people another account found for the same
  // company are not this account's list to read or to export.
  const own = await listContacts();
  const all = companyId ? own.filter((contact) => contact.companyId === companyId) : own;

  const contacts = filterContacts(all, {
    query: url.searchParams.get("q") ?? undefined,
    department: url.searchParams.get("department") ?? undefined,
    verification,
    pocOnly: url.searchParams.get("poc") === "true",
  });

  if (url.searchParams.get("format") === "csv") {
    // The company profiles come from the shared directory, so the export says
    // where a contact was found without needing to copy the profile here.
    const profiles = new Map(
      (await listCompanies()).map((record) => [record.company.id, record.company]),
    );

    const grouped = new Map<string, { company: CompanyProfile; contacts: Contact[] }>();
    for (const contact of contacts) {
      const key = contact.companyId;
      const entry = grouped.get(key) ?? {
        company: profiles.get(key) ?? {
          id: key,
          name: contact.companyName,
          website: "",
          domain: key,
          sources: [],
          createdAt: contact.discoveredAt ?? "",
          updatedAt: contact.discoveredAt ?? "",
        },
        contacts: [],
      };
      entry.contacts.push(contact);
      grouped.set(key, entry);
    }

    return new Response(`﻿${directoryToCsv([...grouped.values()])}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="mono-contacts.csv"`,
        "cache-control": "no-store",
      },
    });
  }

  return NextResponse.json({
    total: all.length,
    departments: departmentsOf(all),
    contacts,
  });
}
