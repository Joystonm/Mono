import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./store";
import { listActiveRuns, writeRun } from "./repository";

/**
 * A run that reads real pages can take a while.
 *
 * The product promises a result, not an exhaustive crawl: a saved directory
 * with eight cited people beats an unsaved run that is still going at
 * midnight. So this watchdog watches the runs on disk and, when one has gone
 * quiet for longer than the budget allows, calls it off and says so.
 *
 * It is driven by the dashboard's own polling rather than by a timer — a
 * timer does not survive Next's dev sandbox, and the dashboard is already
 * asking "how is this run doing?" every few seconds.
 */

/**
 * How long a run may go without recording a step.
 *
 * The pipeline records a step at every stage boundary, and the longest stage
 * — the company crawl — takes a few minutes. Nine minutes of silence means
 * the run is gone, not busy.
 */
const STALE_MS = 9 * 60 * 1000;

/**
 * What has already been noticed, and when.
 *
 * Kept on disk rather than in memory: the server reloads modules while it
 * develops, and a run must not be judged twice just because the module did.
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

/** Only one check at a time, so two polls cannot judge the same run twice. */
let inFlight: Promise<void> | null = null;

export function checkStaleRuns(): Promise<void> {
  if (!inFlight) {
    inFlight = tick()
      .catch((error) => {
        // The watchdog watches the runs; it must never be the reason the site
        // stops answering. A database that is briefly unreachable is a
        // problem for the next check, not for the server.
        console.error("[mono] watchdog check failed:", error);
      })
      .finally(() => {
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
      // The run landed; stop remembering that it ever needed watching.
      if (state[run.id] !== undefined) {
        delete state[run.id];
        changed = true;
      }
      continue;
    }

    const quietFor = now - lastActivity(run);
    if (quietFor < STALE_MS) continue;

    delete state[run.id];
    changed = true;
    console.log(
      `[mono] run ${run.id} has been quiet for ${Math.round(quietFor / 60000)} min — marking it failed`,
    );

    await writeRun(
      {
        ...run,
        status: "failed",
        error:
          "The research stopped making progress and was cut short before it saved. " +
          "Start it again from the run page.",
        updatedAt: new Date().toISOString(),
        steps: [
          ...(run.steps ?? []),
          {
            label: "Run cut short",
            at: new Date().toISOString(),
            note: `No progress for ${Math.round(quietFor / 60000)} minutes`,
          },
        ],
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
