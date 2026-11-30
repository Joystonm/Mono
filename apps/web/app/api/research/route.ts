import { NextResponse } from "next/server";
import type { ResearchRun } from "@mono/types";
import { startAgentSession } from "@/lib/mono/agent";
import { writeRun } from "@/lib/mono/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  let body: { jobUrl?: string; companyUrl?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }

  const jobUrl = String(body.jobUrl ?? "").trim();
  const companyUrl = String(body.companyUrl ?? "").trim();

  if (!isHttpUrl(jobUrl)) {
    return NextResponse.json(
      { error: "The job listing must be a full http(s) URL." },
      { status: 400 },
    );
  }
  if (!isHttpUrl(companyUrl)) {
    return NextResponse.json(
      { error: "The company website must be a full http(s) URL." },
      { status: 400 },
    );
  }

  const runId = crypto.randomUUID();
  const now = new Date().toISOString();

  const run: ResearchRun = {
    id: runId,
    jobUrl,
    companyUrl,
    status: "running",
    createdAt: now,
    updatedAt: now,
    steps: [{ label: "Run accepted", at: now, note: "Queued for the eve research pipeline" }],
  };
  writeRun(run);

  const message = [
    "Mono research run.",
    "",
    `runId: ${runId}`,
    `jobUrl: ${jobUrl}`,
    `companyUrl: ${companyUrl}`,
    "",
    "Follow the mono-pipeline skill end to end: analyse the job listing, research the company,",
    "discover and verify publicly available professional contacts, rank the points of contact for",
    `this role, then call save_research with runId ${runId}.`,
    "Call record_progress as each stage starts so the dashboard can show live progress.",
  ].join("\n");

  const result = await startAgentSession(message);

  if (!result.ok) {
    writeRun({
      ...run,
      status: "failed",
      error: result.error,
      updatedAt: new Date().toISOString(),
      steps: [...run.steps, { label: "Agent unreachable", at: new Date().toISOString(), note: result.error }],
    });
    return NextResponse.json({ error: result.error, runId }, { status: 502 });
  }

  writeRun({
    ...run,
    sessionId: result.sessionId,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, runId, sessionId: result.sessionId });
}
