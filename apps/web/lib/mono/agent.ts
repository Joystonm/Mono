import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findRoot } from "./store";

/**
 * Talking to the eve agent from the dashboard.
 *
 * The agent exposes the standard eve HTTP API under `/eve/v1`. In development
 * Next.js hosts the agent (withEve), so the same origin works; the agent's own
 * port — where the HTTP channel actually listens — is written by eve to
 * `.eve/next-dev-server.json` and changes on every dev session, so it is read
 * at request time rather than hard-coded.
 */

const SESSION_PATH = "/eve/v1/session";

export interface AgentRunResult {
  ok: boolean;
  sessionId?: string;
  error?: string;
}

/** The origin eve published for its local HTTP channel, if it is running. */
function devHostOrigin(): string | null {
  try {
    const file = join(findRoot(), ".eve", "next-dev-server.json");
    if (!existsSync(file)) return null;
    const parsed = JSON.parse(readFileSync(file, "utf8")) as { origin?: string };
    const origin = parsed.origin?.trim();
    return origin ? origin.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

/**
 * The origin the dashboard is being served from.
 *
 * The agent can be mounted on the dashboard's own origin, but a relative URL
 * is meaningless to Node's `fetch` — it has no base to resolve against — so
 * the same-origin fallback has to be spelled out.
 */
async function requestOrigin(): Promise<string | null> {
  try {
    const { headers } = await import("next/headers");
    const request = await headers();
    const host = request.get("x-forwarded-host") ?? request.get("host");
    if (!host) return null;
    const proto = request.get("x-forwarded-proto") ?? "http";
    return `${proto}://${host}`;
  } catch {
    return null;
  }
}

/** Every place the agent might be listening, most specific first. */
async function candidateBases(): Promise<string[]> {
  const bases: string[] = [];
  const configured = process.env.MONO_AGENT_URL?.trim();
  if (configured) bases.push(configured.replace(/\/$/, ""));
  const host = devHostOrigin();
  if (host) bases.push(host);

  const origin = await requestOrigin();
  if (origin) bases.push(origin);

  bases.push("http://127.0.0.1:4274");
  return [...new Set(bases)];
}

interface SessionResponse {
  ok: boolean;
  sessionId?: string;
  error?: string;
}

/** One attempt at talking to the agent, with the cause of a failure kept. */
async function postSession(
  url: string,
  body: { message: string },
): Promise<SessionResponse> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      const payload = (await response.json()) as { sessionId?: string };
      if (!payload.sessionId) {
        return { ok: false, error: "the agent returned no session id" };
      }
      return { ok: true, sessionId: payload.sessionId };
    }

    const text = await response.text().catch(() => "");
    return { ok: false, error: `HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}` };
  } catch (error) {
    return { ok: false, error: describeFailure(error, url) };
  }
}

/**
 * Tries every known base and reports what went wrong at each one — a bare
 * "fetch failed" is useless when the agent may simply be on another port.
 */
async function requestSession(
  pathSuffix: string,
  body: { message: string },
): Promise<AgentRunResult> {
  const failures: string[] = [];

  for (const base of await candidateBases()) {
    const url = `${base}${pathSuffix}`;
    const result = await postSession(url, body);
    if (result.ok) return { ok: true, sessionId: result.sessionId };

    failures.push(`${base} → ${result.error}`);
    if (/\bHTTP (400|401|403)\b/.test(result.error ?? "")) break;
  }

  return {
    ok: false,
    error: `The agent could not be reached. Tried ${failures.join(" · ")}`,
  };
}

export function startAgentSession(message: string): Promise<AgentRunResult> {
  return requestSession(SESSION_PATH, { message });
}

/**
 * Nudge a run that stopped early (for example when a turn ended mid-pipeline).
 *
 * The session id travels in the path: eve rejects the whole request when the
 * body carries a field it does not know.
 */
export function continueAgentSession(sessionId: string, message: string): Promise<AgentRunResult> {
  return requestSession(`${SESSION_PATH}/${encodeURIComponent(sessionId)}`, { message });
}

/**
 * Turns a bare `fetch failed` into something a human can act on: the URL that
 * was tried and the low-level cause (refused connection, DNS, timeout).
 */
export function describeFailure(error: unknown, url: string): string {
  if (!(error instanceof Error)) return String(error);

  const cause = (error as { cause?: unknown }).cause;
  const record = cause && typeof cause === "object" ? (cause as Record<string, unknown>) : null;
  const code = typeof record?.code === "string" ? record.code : null;
  const address = typeof record?.address === "string" ? record.address : null;
  const port = typeof record?.port === "number" ? record.port : null;

  const detail = [code, address, port ? `port ${port}` : null].filter(Boolean).join(" ");
  return `${error.message}${detail ? ` (${detail})` : ""} — ${url}`;
}
