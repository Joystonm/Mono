import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/user";
import { readCompany } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const { id } = await params;
  const record = await readCompany(id);
  if (!record) {
    return NextResponse.json({ error: `No company saved with id ${id}.` }, { status: 404 });
  }
  return NextResponse.json(record);
}
