import { defineTool } from "eve/tools";
import { z } from "zod";
import { readRun, updateRun } from "../lib/store";
import { isConfigured, pushRunProgress, readRunOwner } from "../lib/supabase";

export default defineTool({
  description:
    "Record progress on a research run so the dashboard can show what the agent is doing right now. Call it as each stage of the pipeline starts and finishes.",
  inputSchema: z.object({
    runId: z.string().min(1).describe("The run id from the research request"),
    label: z.string().min(2).describe("What just happened, e.g. 'Job analysed'"),
    note: z.string().optional().describe("A short detail, e.g. 'Senior Backend Engineer'"),
  }),
  async execute({ runId, label, note }) {
    const run = updateRun(runId, { step: { label, note } });
    const at = new Date().toISOString();

    /*
     * The dashboard reads Postgres when Mono is running with Supabase, so
     * the step is mirrored there too. The owner comes from the run, never
     * from whoever happens to be calling.
     */
    let mirrored = false;
    if (isConfigured()) {
      const ownerId = (await readRunOwner(runId)) ?? readRun(runId)?.userId ?? null;
      if (ownerId) {
        try {
          await pushRunProgress(ownerId, runId, { label, note, at });
          mirrored = true;
        } catch (cause) {
          console.error(
            `[mono] could not record progress for run ${runId}:`,
            cause instanceof Error ? cause.message : cause,
          );
        }
      }
    }

    if (!run && !mirrored) {
      return { ok: false, error: `No run found with id ${runId}.` };
    }
    return {
      ok: true,
      runId,
      steps: run?.steps.length ?? 0,
      status: run?.status ?? "running",
      mirrored,
    };
  },
});
