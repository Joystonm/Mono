import { NextResponse } from "next/server";
import { signUp } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Creates an account.
 *
 * The work is done server-side, because the session has to be written as a
 * cookie the server can read back — and because the password never has to
 * travel further than this request.
 */
export async function POST(request: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request body must be JSON." }, { status: 400 });
  }

  const result = await signUp(String(body.email ?? ""), String(body.password ?? ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    user: result.user,
    needsConfirmation: result.needsConfirmation ?? false,
  });
}
