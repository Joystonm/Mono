import { NextResponse } from "next/server";
import type { ResearchRun } from "@mono/types";
import { authorize } from "@/lib/auth/user";
import { startAgentSession } from "@/lib/mono/agent";
import { writeRun } from "@/lib/mono/repository";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import { signedUrl } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * How long the agent's link to an uploaded listing stays readable.
 *
 * The object itself is never public — this is a signed link to one file in
 * a private bucket. A day is long enough for the run to be read afterwards
 * and short enough for a leaked link to stop working.
 */
const SIGNED_URL_TTL = 24 * 60 * 60;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  let body: { jobUrl?: string; companyUrl?: string; jobPath?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }

  const companyUrl = String(body.companyUrl ?? "").trim();
  const jobPath = String(body.jobPath ?? "").trim();
  let jobUrl = String(body.jobUrl ?? "").trim();

  if (!isHttpUrl(companyUrl)) {
    return NextResponse.json(
      { error: "The company website must be a full http(s) URL." },
      { status: 400 },
    );
  }

  /*
   * An uploaded listing lives in storage, not on the open web. The agent
   * still needs an https URL it can fetch, so the run gets a short-lived
   * signed one and keeps the durable path alongside it.
   */
  if (jobPath) {
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Uploaded listings need Supabase Storage. Paste the listing URL instead." },
        { status: 503 },
      );
    }
    const signed = await signedUrl(jobPath, SIGNED_URL_TTL);
    if (!signed) {
      return NextResponse.json(
        { error: "That upload could not be opened. Upload it again." },
        { status: 502 },
      );
    }
    jobUrl = signed;
  }

  if (!isHttpUrl(jobUrl)) {
    return NextResponse.json(
      { error: "The job listing must be a full http(s) URL." },
      { status: 400 },
    );
  }

  // Ownership is stamped here and never guessed later.
  const userId = auth.user.id;

  const runId = crypto.randomUUID();
  const now = new Date().toISOString();

  const run: ResearchRun = {
    id: runId,
    jobUrl,
    ...(jobPath ? { jobPath } : {}),
    companyUrl,
    status: "running",
    createdAt: now,
    updatedAt: now,
    steps: [{ label: "Run accepted", at: now, note: "Queued for the eve research pipeline" }],
    userId,
  };
  await writeRun(run, userId);

  const message = [
    "Mono research run.",
    "",
    `runId: ${runId}`,
    `jobUrl: ${jobUrl}`,
    `companyUrl: ${companyUrl}`,
    ...(userId ? [`ownerUserId: ${userId}`] : []),
    ...(jobPath ? [`jobPath: ${jobPath}`] : []),
    "",
    "Follow the mono-pipeline skill end to end: analyse the job listing, research the company,",
    "discover and verify publicly available professional contacts, rank the points of contact for",
    `this role, then call save_research with runId ${runId}.`,
    "Call record_progress as each stage starts so the dashboard can show live progress.",
  ].join("\n");

  const result = await startAgentSession(message);

  if (!result.ok) {
    await writeRun(
      {
        ...run,
        status: "failed",
        error: result.error,
        updatedAt: new Date().toISOString(),
        steps: [...run.steps, { label: "Agent unreachable", at: new Date().toISOString(), note: result.error }],
      },
      userId,
    );
    return NextResponse.json({ error: result.error, runId }, { status: 502 });
  }

  await writeRun(
    {
      ...run,
      sessionId: result.sessionId,
      updatedAt: new Date().toISOString(),
    },
    userId,
  );

  return NextResponse.json({ ok: true, runId, sessionId: result.sessionId });
}
