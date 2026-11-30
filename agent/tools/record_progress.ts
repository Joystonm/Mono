import { defineTool } from "eve/tools";
import { z } from "zod";
import { updateRun } from "../lib/store";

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
    if (!run) {
      return { ok: false, error: `No run found with id ${runId}.` };
    }
    return { ok: true, runId, steps: run.steps.length, status: run.status };
  },
});
