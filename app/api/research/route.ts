import { NextResponse } from "next/server";
import type { ResearchRun } from "@mono/types";
import { authorize } from "@/lib/auth/user";
import { writeRun } from "@/lib/mono/repository";
import { startResearch } from "@/lib/research/start";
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
    steps: [{ label: "Run accepted", at: now, note: "Queued for the research pipeline" }],
    userId,
  };
  await writeRun(run, userId);

  /*
   * The research itself happens away from this request: on Netlify in a
   * background function, locally in the server process. Either way the
   * browser gets its run id now and watches the run page while the work
   * happens.
   */
  const started = await startResearch({
    runId,
    jobUrl,
    companyUrl,
    userId,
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
          ...run.steps,
          { label: "Research could not start", at: new Date().toISOString(), note: started.error },
        ],
      },
      userId,
    );
    return NextResponse.json({ error: started.error, runId }, { status: 502 });
  }

  await writeRun(
    {
      ...run,
      updatedAt: new Date().toISOString(),
      steps: [
        ...run.steps,
        {
          label: "Research started",
          at: new Date().toISOString(),
          note:
            started.where === "function"
              ? "Running in a Netlify background function"
              : "Running in the server process",
        },
      ],
    },
    userId,
  );

  return NextResponse.json({ ok: true, runId });
}
