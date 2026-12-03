import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/user";
import { readRun, writeRun } from "@/lib/mono/repository";
import { startResearch } from "@/lib/research/start";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Runs the research again.
 *
 * A run can end before the pipeline finishes — a specialist stage can be cut
 * short, the host can interrupt it, or the operator may want the directory
 * rebuilt with a different model or a newer listing. This starts the same
 * run over: the pipeline redoes the stages and saves over the same company
 * record, keeping the contacts it already found.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const { runId } = await params;
  const run = await readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `No run found with id ${runId}.` }, { status: 404 });
  }

  if (run.status === "running" || run.status === "queued") {
    return NextResponse.json(
      { error: "This run is still going. Give it a moment before starting it again." },
      { status: 409 },
    );
  }

  const now = new Date().toISOString();
  await writeRun(
    {
      ...run,
      status: "running",
      error: undefined,
      updatedAt: now,
      steps: [...(run.steps ?? []), { label: "Run restarted", at: now, note: "Starting the research again" }],
    },
    run.userId ?? auth.user.id,
  );

  const started = await startResearch({
    runId: run.id,
    jobUrl: run.jobUrl,
    companyUrl: run.companyUrl,
    userId: run.userId ?? auth.user.id,
    origin: new URL(request.url).origin,
  });

  if (!started.ok) {
    await writeRun(
      {
        ...run,
        status: "failed",
        error: started.error,
        updatedAt: new Date().toISOString(),
        steps: [
          ...(run.steps ?? []),
          { label: "Research could not start", at: new Date().toISOString(), note: started.error },
        ],
      },
      run.userId ?? auth.user.id,
    );
    return NextResponse.json({ error: started.error, runId: run.id }, { status: 502 });
  }

  return NextResponse.json({ ok: true, runId: run.id });
}
