import { NextResponse } from "next/server";
import { signIn } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Checks an email and a password, and starts a session. */
export async function POST(request: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }

  const result = await signIn(String(body.email ?? ""), String(body.password ?? ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }

  return NextResponse.json({ ok: true, user: result.user });
}
