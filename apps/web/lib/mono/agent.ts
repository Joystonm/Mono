/**
 * Talking to the eve agent from the dashboard.
 *
 * The agent exposes the standard eve HTTP API under `/eve/v1`. In development
 * Next.js hosts the agent (withEve), so the same origin works; a standalone
 * agent is reachable on its own port, which is the fallback.
 */

const SESSION_PATH = "/eve/v1/session";

export interface AgentRunResult {
  ok: boolean;
  sessionId?: string;
  error?: string;
}

function candidateBases(): string[] {
  const configured = process.env.MONO_AGENT_URL?.trim();
  const bases: string[] = [];
  if (configured) bases.push(configured.replace(/\/$/, ""));
  bases.push(""); // same origin
  bases.push("http://127.0.0.1:4274");
  return bases;
}

export async function startAgentSession(message: string): Promise<AgentRunResult> {
  let lastError = "The agent could not be reached.";

  for (const base of candidateBases()) {
    const url = `${base}${SESSION_PATH}`;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });

      if (response.ok) {
        const payload = (await response.json()) as { sessionId?: string };
        if (payload.sessionId) return { ok: true, sessionId: payload.sessionId };
        lastError = "The agent accepted the run but returned no session id.";
        continue;
      }

      const text = await response.text().catch(() => "");
      lastError = `Agent returned HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`;
      // An auth or validation problem will repeat on every base — stop early.
      if (response.status === 401 || response.status === 403 || response.status === 400) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  return { ok: false, error: lastError };
}

/** Nudge a run that stopped early (for example when a turn ended mid-pipeline). */
export async function continueAgentSession(sessionId: string, message: string): Promise<AgentRunResult> {
  const bases = candidateBases();
  let lastError = "The agent could not be reached.";

  for (const base of bases) {
    try {
      const response = await fetch(`${base}${SESSION_PATH}/${encodeURIComponent(sessionId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (response.ok) {
        const payload = (await response.json()) as { sessionId?: string };
        return { ok: true, sessionId: payload.sessionId ?? sessionId };
      }
      lastError = `Agent returned HTTP ${response.status}`;
      if (response.status === 401 || response.status === 403 || response.status === 400) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  return { ok: false, error: lastError };
}
