import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "./mode";

/**
 * The server's Supabase client, bound to the request's cookies.
 *
 * `@supabase/ssr` keeps the session in cookies rather than localStorage,
 * so a server component can read the signed-in user and a route handler
 * can act on their behalf without a round trip to the client.
 */
export async function createClient() {
  const url = supabaseUrl();
  const key = supabaseAnonKey();
  if (!url || !key) {
    throw new Error("Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY.");
  }

  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // A Server Component cannot always write cookies (it may be
          // rendering a streamed response). The proxy refreshes the
          // session on the next request, so this is safe to ignore.
        }
      },
    },
  });
}

/** The signed-in user, or null when there is no session. */
export async function getUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * The user's access token.
 *
 * The session's bearer token, for a server-side call that has to act on
 * the signed-in user's behalf rather than on the service role's.
 */
export async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
