import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/mode";

/**
 * The request gate.
 *
 * Next 16 calls this file on every request (its successor to
 * `middleware.ts`). It does two things:
 *
 * 1. Refreshes the Supabase session cookie, so a signed-in user's access
 *    token is never stale.
 * 2. Keeps unauthenticated visitors out of the dashboard and out of the
 *    agent's own routes.
 *
 * Without a Supabase project Mono signs people in itself, and the session
 * cookie is signed with a secret kept on disk — which the Edge runtime
 * cannot read. So in that mode the gate only does what it can: it sends a
 * visitor who already holds a session away from the sign-in pages. The
 * dashboard itself checks the session properly, in the layout.
 */

/** Pages a signed-out visitor may see. */
const PUBLIC_PATHS = ["/login", "/signup"];

/** Paths that are not pages and must never redirect. */
function isAsset(pathname: string): boolean {
  return (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/eve") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.svg"
  );
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isAsset(pathname)) return NextResponse.next({ request });

  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (!isSupabaseConfigured()) {
    const signedIn = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
    if (signedIn && isPublic) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl()!, supabaseAnonKey()!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // The refreshed session has to go back on the request *and* on the
        // response: the first for the server components about to read it,
        // the second so the browser keeps it.
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  if (user && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
