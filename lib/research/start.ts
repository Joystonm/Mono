import { runResearchPipeline } from "./pipeline";
import { updateRun } from "./store";

/**
 * Starting a research run.
 *
 * On Netlify the pipeline runs as a background function: the request that
 * creates the run calls the function, the function answers 202 straight away
 * and the research happens in the background for up to fifteen minutes.
 *
 * Locally there is no function runtime, so the same pipeline runs in the
 * server process instead — fire and forget, so the browser is not left
 * waiting on a request that takes minutes to answer.
 */

export interface StartResearchInput {
  runId: string;
  jobUrl: string;
  companyUrl: string;
  userId: string | null;
  /** The origin the site is being served from. */
  origin: string;
}

/** The path of the background function on the deployed site. */
export const BACKGROUND_FUNCTION_PATH = "/.netlify/functions/mono-research";

/** True when there is a Netlify function runtime to hand the work to. */
export function hasFunctionRuntime(): boolean {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_LOCAL);
}

export type StartResult = { ok: true; where: "function" | "process" } | { ok: false; error: string };

export async function startResearch(input: StartResearchInput): Promise<StartResult> {
  const payload = {
    runId: input.runId,
    jobUrl: input.jobUrl,
    companyUrl: input.companyUrl,
    userId: input.userId,
  };

  if (hasFunctionRuntime()) {
    const secret = process.env.MONO_FUNCTION_SECRET?.trim();
    let response: Response;
    try {
      response = await fetch(new URL(BACKGROUND_FUNCTION_PATH, input.origin), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(secret ? { "x-mono-secret": secret } : {}),
        },
        body: JSON.stringify(payload),
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      return { ok: false, error: `The research function could not be reached: ${message}` };
    }

    // A background function answers 202; anything else is a real problem.
    if (!response.ok && response.status !== 202) {
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        error: `The research function answered HTTP ${response.status}.${detail ? ` ${detail.slice(0, 200)}` : ""}`,
      };
    }

    return { ok: true, where: "function" };
  }

  /*
   * No function runtime: run the pipeline here, in the background.
   *
   * The promise is deliberately not awaited — the browser asked for a run,
   * not for its result, and the run page polls for that.
   */
  void runResearchPipeline(payload).catch(async (cause) => {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[mono] run ${payload.runId} failed:`, message);
    try {
      await updateRun(payload.userId, payload.runId, {
        status: "failed",
        error: message,
        step: { label: "Research failed", note: message.slice(0, 300) },
      });
    } catch {
      // The run is already lost; the log is what is left.
    }
  });

  return { ok: true, where: "process" };
}
