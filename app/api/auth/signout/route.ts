import { NextResponse } from "next/server";
import { signOut } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signs the current account out.
 *
 * A plain form post, so it works with the JavaScript turned off — and the
 * redirect takes the browser back to the sign-in page.
 */
export async function POST(request: Request) {
  await signOut();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
