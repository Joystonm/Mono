import { loadEnv } from "../apps/web/lib/research/env.ts";

/**
 * An end-to-end research run, outside the dashboard.
 *
 * This is the check that the pipeline still works after the port: the same
 * four specialists, the same tools, the same store — started here instead of
 * by the dashboard, so a failure points at the pipeline and not at the UI.
 *
 *   npm run e2e -- <job listing url> <company website>
 *
 * Point `MONO_DATA_DIR` at a scratch directory to keep the run out of the
 * research that ships with the repository.
 */

loadEnv();

const { runResearchPipeline } = await import("../apps/web/lib/research/pipeline.ts");
const { writeRun } = await import("../apps/web/lib/mono/store.ts");

const jobUrl = process.argv[2]?.trim();
const companyUrl = process.argv[3]?.trim();

if (!jobUrl || !companyUrl) {
  console.error("usage: npm run e2e -- <job listing url> <company website>");
  process.exit(1);
}

const runId = crypto.randomUUID();
const now = new Date().toISOString();

writeRun(
  {
    id: runId,
    jobUrl,
    companyUrl,
    status: "running",
    createdAt: now,
    updatedAt: now,
    steps: [{ label: "Run accepted", at: now, note: "end-to-end check" }],
  },
  null,
);

console.log(`[mono] run ${runId}`);
console.log(`[mono] listing  ${jobUrl}`);
console.log(`[mono] company  ${companyUrl}`);

const startedAt = Date.now();

try {
  const outcome = await runResearchPipeline({ runId, jobUrl, companyUrl, userId: null });
  console.log(`\n[mono] finished in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  console.log(JSON.stringify(outcome, null, 2));
} catch (cause) {
  // A crash here is a bug in the pipeline itself, not a finding.
  console.error(`\n[mono] the run threw after ${Math.round((Date.now() - startedAt) / 1000)}s`);
  console.error(cause);
  process.exit(1);
}
