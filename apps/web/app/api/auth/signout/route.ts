import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signs the current account out.
 *
 * `signOut()` clears the session cookies through the server client, and the
 * redirect takes the browser back to the sign-in page.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // A failed sign-out still has to leave the dashboard.
  }
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
