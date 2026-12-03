import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/user";
import { dbSaveCompany, dbWriteRun } from "@/lib/mono/db";
import { storeMode } from "@/lib/mono/mode";
import { listCompanies, listRuns } from "@/lib/mono/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Copies the bundled research into the signed-in account.
 *
 * A new account starts empty — the sample dataset lives in the repository,
 * not in the database. This imports it, keeping the `sample` flag so the
 * dashboard still labels it as sample rather than as live research.
 *
 * Only the mode that needs it offers it: a Netlify deployment reads the
 * shipped research straight out of the build, and the file store already
 * has it on disk.
 */
export async function POST() {
  const mode = storeMode();

  if (mode === "files") {
    return NextResponse.json(
      { error: "There is no database to import into — the bundled research is already on disk." },
      { status: 503 },
    );
  }

  if (mode === "netlify") {
    return NextResponse.json(
      { error: "The shipped research is already on file — a Netlify deployment reads it without importing." },
      { status: 503 },
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to import the bundled research." }, { status: 401 });
  }

  const records = listCompanies();
  const runs = listRuns(200);

  for (const record of records) {
    await dbSaveCompany(user.id, record);
  }
  for (const run of runs) {
    await dbWriteRun(user.id, run);
  }

  return NextResponse.json({ ok: true, companies: records.length, runs: runs.length });
}
