import { authorize } from "@/lib/auth/user";
import { readCompany } from "@/lib/mono/repository";
import { contactsToCsv } from "@/lib/mono/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return new Response(auth.error, { status: 401 });

  const { id } = await params;
  const record = await readCompany(id);
  if (!record) {
    return new Response("Company not found", { status: 404 });
  }

  const csv = contactsToCsv(record.company, record.contacts, record.sample);
  const filename = `${record.company.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-contacts.csv`;

  return new Response(`﻿${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
