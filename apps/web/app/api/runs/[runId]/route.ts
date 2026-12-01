import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/user";
import { readCompany, readRun } from "@/lib/mono/repository";
import { checkStaleRuns } from "@/lib/mono/watchdog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const { runId } = await params;

  // The dashboard polls this while a run is in flight, which makes it the
  // heartbeat that keeps a crawling run from running forever.
  void checkStaleRuns();

  const run = await readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `No run found with id ${runId}.` }, { status: 404 });
  }

  const record = run.companyId ? await readCompany(run.companyId) : null;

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
