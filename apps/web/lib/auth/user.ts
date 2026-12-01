import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import { createClient as supabaseServerClient, getUser as supabaseUser } from "@/lib/supabase/server";
import { authenticate, createAccount, readAccounts } from "./accounts";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, createToken, readToken } from "./session";

/**
 * Who is signed in.
 *
 * Mono has two backends for the same question. With a Supabase project it
 * is Supabase's session; without one it is Mono's own — a signed cookie and
 * a small account book on disk. Everything above this module asks
 * `getCurrentUser()` and never has to know which is in play.
 */

export type AuthUser = {
  id: string;
  email: string;
};

export type AuthResult =
  | { ok: true; user: AuthUser; needsConfirmation?: boolean }
  | { ok: false; error: string };

/**
 * The account a request is acting as.
 *
 * A route that changes something — starting a run, exporting, sharing —
 * asks this first. There is no anonymous access: the dashboard and every
 * route behind it belong to a signed-in account.
 */
export type Authorized = { ok: true; user: AuthUser } | { ok: false; error: string };

export async function authorize(): Promise<Authorized> {
  const user = await getCurrentUser();
  if (user) return { ok: true, user };
  return { ok: false, error: "Sign in to continue." };
}

/** The signed-in account, or null. */
export async function getCurrentUser(): Promise<AuthUser | null> {
  if (isSupabaseConfigured()) {
    const user = await supabaseUser();
    return user ? { id: user.id, email: user.email ?? "" } : null;
  }
  return localUser();
}

/** The account a local session cookie belongs to, or null. */
async function localUser(): Promise<AuthUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const id = await readToken(token);
    if (!id) return null;

    const account = readAccounts().find((entry) => entry.id === id);
    return account ? { id: account.id, email: account.email } : null;
  } catch {
    // No request scope — a background task, not a signed-in visitor.
    return null;
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production",
  };
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Creates an account and starts a session. */
export async function signUp(email: string, password: string): Promise<AuthResult> {
  if (!isEmail(email)) {
    return { ok: false, error: "That does not look like an email address." };
  }
  if (password.length < 8) {
    return { ok: false, error: "Use a password of at least eight characters." };
  }

  if (isSupabaseConfigured()) {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) return { ok: false, error: error.message };
    if (!data.session) {
      // The project asks new accounts to confirm their email first.
      return {
        ok: true,
        needsConfirmation: true,
        user: { id: data.user?.id ?? "", email: email.trim() },
      };
    }
    return { ok: true, user: { id: data.user!.id, email: data.user!.email ?? email.trim() } };
  }

  try {
    const account = await createAccount(email, password);
    const store = await cookies();
    store.set(SESSION_COOKIE, await createToken(account.id), cookieOptions());
    return { ok: true, user: { id: account.id, email: account.email } };
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : "The account could not be created.",
    };
  }
}

/** Checks an email and a password, and starts a session. */
export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (isSupabaseConfigured()) {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, user: { id: data.user!.id, email: data.user!.email ?? email.trim() } };
  }

  const account = await authenticate(email, password);
  if (!account) {
    return { ok: false, error: "That email and password do not match an account." };
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, await createToken(account.id), cookieOptions());
  return { ok: true, user: { id: account.id, email: account.email } };
}

/** Ends the session, whichever backend it belongs to. */
export async function signOut(): Promise<void> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await supabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // A failed sign-out still has to leave the dashboard.
    }
    return;
  }

  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
