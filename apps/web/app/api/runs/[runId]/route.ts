import { NextResponse } from "next/server";
import { readCompany, readRun } from "@/lib/mono/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const { runId } = await params;
  const run = readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `No run found with id ${runId}.` }, { status: 404 });
  }

  const record = run.companyId ? readCompany(run.companyId) : null;

  return NextResponse.json({
    run,
    company: record
      ? {
          id: record.company.id,
          name: record.company.name,
          domain: record.company.domain,
          industry: record.company.industry,
          contactCount: record.contacts.length,
          pocCount: record.contacts.filter((contact) => contact.pocRelevant).length,
        }
      : null,
  });
}
