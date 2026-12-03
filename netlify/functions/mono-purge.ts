import { purgeExpiredResearch } from "../../apps/web/lib/mono/repository";

/**
 * The freshness sweep.
 *
 * A contact directory is only worth reading while it is current: people move
 * on, and an address that was right a year ago is worse than no address. So
 * research older than the freshness window is deleted, and the shared
 * directory only ever holds what is still worth sending email to.
 *
 * This runs on a schedule — once a day — and the pipeline also runs it
 * whenever new research arrives, so a site that is busy never keeps a stale
 * record and a quiet one still tidies itself up.
 */
export default async (): Promise<Response> => {
  try {
    const purged = await purgeExpiredResearch();
    console.log(
      `[mono] freshness sweep — ${purged.companies} companies, ${purged.contacts} contacts and ${purged.runs} runs removed`,
    );
    return new Response(JSON.stringify(purged), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error("[mono] the freshness sweep failed:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
};
