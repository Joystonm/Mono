import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./store";
import { listActiveRuns, writeRun } from "./repository";
import { continueAgentSession } from "./agent";

/**
 * A run that reads real pages can crawl.
 *
 * The product promises a result, not an exhaustive crawl: a saved directory
 * with eight cited people beats an unsaved run that is still going at
 * midnight. So this watchdog watches the runs on disk and, when one has gone
 * quiet for longer than the budget allows, tells the agent to stop looking
 * and save what it already has.
 *
 * It is driven by the dashboard's own polling rather than by a timer — a
 * timer does not survive Next's dev sandbox, and the dashboard is already
 * asking "how is this run doing?" every few seconds.
 */

/** How long a run may go without recording a step before it is nudged. */
const STALE_MS = 6 * 60 * 1000;

/** How long to wait after the first nudge before calling the run off. */
const GIVE_UP_MS = 5 * 60 * 1000;

/**
 * What has already been nudged, and when.
 *
 * Kept on disk rather than in memory: the server reloads modules while it
 * develops, and a run must not be nudged twice just because the module did.
 */
function statePath(): string {
  return join(dataDir(), ".watchdog.json");
}

function readState(): Record<string, number> {
  try {
    const file = statePath();
    if (!existsSync(file)) return {};
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeState(state: Record<string, number>): void {
  try {
    writeFileSync(statePath(), JSON.stringify(state, null, 2), "utf8");
  } catch {
    // A watchdog that cannot remember is still better than no watchdog.
  }
}

/** The last time something happened in this run, as a timestamp. */
function lastActivity(run: { createdAt: string; updatedAt: string; steps: { at: string }[] }): number {
  const stamps = [run.createdAt, run.updatedAt, ...run.steps.map((step) => step.at)]
    .filter(Boolean)
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value));
  return stamps.length > 0 ? Math.max(...stamps) : Date.now();
}

/** Only one check at a time, so two polls cannot nudge the same run twice. */
let inFlight: Promise<void> | null = null;

export function checkStaleRuns(): Promise<void> {
  if (!inFlight) {
    inFlight = tick().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function tick(): Promise<void> {
  const runs = await listActiveRuns();
  const state = readState();
  const now = Date.now();
  let changed = false;

  for (const run of runs) {
    if (run.status !== "running" && run.status !== "queued") {
      // The run landed; stop remembering that it ever needed a nudge.
      if (state[run.id] !== undefined) {
        delete state[run.id];
        changed = true;
      }
      continue;
    }
    if (!run.sessionId) continue;

    const quietFor = now - lastActivity(run);
    const nudged = state[run.id];

    if (nudged === undefined) {
      if (quietFor < STALE_MS) continue;

      state[run.id] = now;
      changed = true;
      console.log(
        `[mono] run ${run.id} has been quiet for ${Math.round(quietFor / 60000)} min — asking it to save`,
      );

      const nudge = await continueAgentSession(
        run.sessionId,
        `Time check on Mono research run ${run.id}: you have gone quiet for more than ` +
          `${Math.round(quietFor / 60000)} minutes. Stop all discovery now — no more crawling, ` +
          `searching or verifying. Rank the contacts and company facts you already have for the ` +
          `role, then call save_research with runId ${run.id} immediately. A saved run with fewer ` +
          `contacts is worth more than an unsaved run with more.`,
      );
      if (!nudge.ok) {
        /*
         * The agent could not be reached. The nudge is remembered anyway:
         * a session that cannot be reached now will not save anything later
         * either, so the run has to end up failed rather than running for
         * ever. Forgetting the nudge here would only start the whole cycle
         * again on the next poll.
         */
        console.log(`[mono] run ${run.id} could not be nudged: ${nudge.error}`);
      }
      continue;
    }

    // Nudged and still quiet: call the run off so the dashboard is honest.
    if (now - nudged < GIVE_UP_MS) continue;

    delete state[run.id];
    changed = true;
    console.log(`[mono] run ${run.id} did not save after being nudged — marking it failed`);
    await writeRun(
      {
        ...run,
        status: "failed",
        error:
          "The run stopped making progress and was cut short before it saved. " +
          "Start it again, or open the run page and continue the session.",
        updatedAt: new Date().toISOString(),
      },
      run.userId,
    );
  }

  if (changed) writeState(state);
}

/** Used by `instrumentation.ts` when the server is not being polled. */
export function startWatchdog(): void {
  const scope = globalThis as typeof globalThis & { __monoWatchdog?: NodeJS.Timeout };
  if (scope.__monoWatchdog) return;
  scope.__monoWatchdog = setInterval(() => {
    void checkStaleRuns();
  }, 60 * 1000);
  scope.__monoWatchdog.unref?.();
  console.log("[mono] research-run watchdog started");
}
