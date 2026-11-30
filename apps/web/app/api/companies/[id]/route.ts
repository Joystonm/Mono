import { NextResponse } from "next/server";
import { readCompany } from "@/lib/mono/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const record = readCompany(id);
  if (!record) {
    return NextResponse.json({ error: `No company saved with id ${id}.` }, { status: 404 });
  }
  return NextResponse.json(record);
}
