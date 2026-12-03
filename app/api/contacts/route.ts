import { NextResponse } from "next/server";
import type { VerificationStatus } from "@mono/types";
import { authorize } from "@/lib/auth/user";
import { departmentsOf, filterContacts } from "@/lib/mono/filter";
import { directoryToCsv } from "@/lib/mono/csv";
import { listCompanies } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every contact Mono knows about, across all saved companies. */
export async function GET(request: Request) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const url = new URL(request.url);
  const verification = (url.searchParams.get("verification") ?? "all") as VerificationStatus | "all";
  const companyId = url.searchParams.get("company") ?? undefined;

  const records = (await listCompanies()).filter(
    (record) => !companyId || record.company.id === companyId,
  );

  const all = records.flatMap((record) =>
    record.contacts.map((contact) => ({ ...contact, companyName: record.company.name })),
  );

  const contacts = filterContacts(all, {
    query: url.searchParams.get("q") ?? undefined,
    department: url.searchParams.get("department") ?? undefined,
    verification,
    pocOnly: url.searchParams.get("poc") === "true",
  });

  if (url.searchParams.get("format") === "csv") {
    const scoped = records
      .map((record) => ({
        company: record.company,
        contacts: record.contacts.filter((contact) =>
          contacts.some((match) => match.id === contact.id),
        ),
        sample: record.sample,
      }))
      .filter((entry) => entry.contacts.length > 0);

    return new Response(`﻿${directoryToCsv(scoped)}`, {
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
