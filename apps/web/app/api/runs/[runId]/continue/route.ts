import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/user";
import { continueAgentSession } from "@/lib/mono/agent";
import { readRun, writeRun } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A research turn can end before the pipeline finishes — for example if a
 * specialist task is still open. This nudges the agent to keep going.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const { runId } = await params;
  const run = await readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `No run found with id ${runId}.` }, { status: 404 });
  }
  if (!run.sessionId) {
    return NextResponse.json(
      { error: "This run has no agent session to continue." },
      { status: 409 },
    );
  }

  const result = await continueAgentSession(
    run.sessionId,
    `Continue Mono research run ${runId}. Finish any remaining pipeline stage (job analysis, company research, contact discovery, POC ranking) and call save_research with runId ${runId}. If the research is already saved, just report that it is done.`,
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  await writeRun({ ...run, updatedAt: new Date().toISOString() }, run.userId);
  return NextResponse.json({ ok: true, runId });
}
