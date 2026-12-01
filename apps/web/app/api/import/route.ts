import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/user";
import { dbSaveCompany, dbWriteRun } from "@/lib/mono/db";
import { listCompanies, listRuns } from "@/lib/mono/store";
import { isSupabaseConfigured } from "@/lib/supabase/mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Copies the bundled research into the signed-in account.
 *
 * A new account starts empty — the sample dataset lives in the repository,
 * not in the database. This imports it, keeping the `sample` flag so the
 * dashboard still labels it as sample rather than as live research.
 */
export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "There is no database to import into — the bundled research is already on disk." },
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
