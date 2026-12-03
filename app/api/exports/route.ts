import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/user";
import { readCompany } from "@/lib/mono/repository";
import { contactsToCsv } from "@/lib/mono/csv";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import { SNAPSHOT_TTL, signedUrl, uploadSnapshot } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The byte-order mark is what makes Excel read the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

/**
 * Freezes one company's directory and hands back a link to it.
 *
 * The export the user downloads is a snapshot of now; this one is stored, so
 * it can be pasted into a message and opened by whoever receives it — without
 * that person needing an account, and without the file ever being public.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Shared snapshots need Supabase Storage. Download the CSV instead." },
      { status: 503 },
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to share a snapshot." }, { status: 401 });
  }

  let body: { companyId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }

  const companyId = String(body.companyId ?? "").trim();
  if (!companyId) {
    return NextResponse.json({ error: "Which company?" }, { status: 400 });
  }

  const record = await readCompany(companyId, user.id);
  if (!record) {
    return NextResponse.json({ error: "Company not found." }, { status: 404 });
  }

  const csv = contactsToCsv(record.company, record.contacts, record.sample);
  const slug = record.company.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "company";

  try {
    const path = await uploadSnapshot(user.id, `${slug}-contacts`, Buffer.from(`${BOM}${csv}`, "utf8"));
    const url = await signedUrl(path, SNAPSHOT_TTL);
    if (!url) {
      return NextResponse.json({ error: "The snapshot was stored but its link could not be signed." }, { status: 502 });
    }

    return NextResponse.json({
      ok: true,
      path,
      url,
      expiresIn: SNAPSHOT_TTL,
      expiresAt: new Date(Date.now() + SNAPSHOT_TTL * 1000).toISOString(),
      contacts: record.contacts.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The snapshot could not be stored." },
      { status: 500 },
    );
  }
}
