import { NextResponse } from "next/server";
import type { VerificationStatus } from "@mono/types";
import { authorize } from "@/lib/auth/user";
import { departmentsOf, filterContacts } from "@/lib/mono/filter";
import { readCompany } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const { id } = await params;
  const record = await readCompany(id);
  if (!record) {
    return NextResponse.json({ error: `No company saved with id ${id}.` }, { status: 404 });
  }

  const url = new URL(request.url);
  const verification = (url.searchParams.get("verification") ?? "all") as VerificationStatus | "all";
  const contacts = filterContacts(record.contacts, {
    query: url.searchParams.get("q") ?? undefined,
    department: url.searchParams.get("department") ?? undefined,
    verification,
    pocOnly: url.searchParams.get("poc") === "true",
  });

  return NextResponse.json({
    companyId: record.company.id,
    companyName: record.company.name,
    total: record.contacts.length,
    departments: departmentsOf(record.contacts),
    contacts,
  });
}
