import { runResearchPipeline } from "../../apps/web/lib/research/pipeline";
import { updateRun } from "../../apps/web/lib/research/store";

/**
 * The research pipeline, as a Netlify background function.
 *
 * A research run reads real pages for minutes. A Netlify function that
 * answers the browser has ten seconds; a background function has fifteen
 * minutes and returns 202 the moment it starts. This is that function.
 *
 * The dashboard's `/api/research` route creates the run and then calls this
 * function, so the browser gets its run id straight away and watches the
 * run page while the research happens in the background.
 */

export const config = {
  background: true,
};

/**
 * The shared secret.
 *
 * The function is a public URL, so it only accepts work that carries the
 * secret the site already has. Without a secret configured (a local run, or
 * a site that does not need one) the check is skipped.
 */
function authorised(request: Request): boolean {
  const secret = process.env.MONO_FUNCTION_SECRET?.trim();
  if (!secret) return true;
  return request.headers.get("x-mono-secret") === secret;
}

export default async (request: Request): Promise<Response> => {
  if (!authorised(request)) {
    return new Response(JSON.stringify({ error: "Not authorised." }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  let body: { runId?: string; jobUrl?: string; companyUrl?: string; userId?: string | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(JSON.stringify({ error: "The request body must be JSON." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  const runId = String(body.runId ?? "").trim();
  const jobUrl = String(body.jobUrl ?? "").trim();
  const companyUrl = String(body.companyUrl ?? "").trim();
  const userId = body.userId ?? null;

  if (!runId || !jobUrl || !companyUrl) {
    return new Response(
      JSON.stringify({ error: "runId, jobUrl and companyUrl are all required." }),
      { status: 400, headers: { "content-type": "application/json" } },
    );
  }

  try {
    const outcome = await runResearchPipeline({ runId, jobUrl, companyUrl, userId });
    return new Response(JSON.stringify(outcome), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[mono] run ${runId} failed:`, message);

    try {
      await updateRun(userId, runId, {
        status: "failed",
        error: message,
        step: { label: "Research failed", note: message.slice(0, 300) },
      });
    } catch {
      // The run is already lost; the log is what is left.
    }

    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
};
