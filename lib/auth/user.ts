import { cookies } from "next/headers";
import {
  authenticate as databaseAuthenticate,
  createAccount as databaseCreateAccount,
  readAccount,
} from "../netlify/accounts";
import { isNetlifyDatabaseConfigured } from "../netlify/mode";
import { isSupabaseConfigured } from "../supabase/mode";
import { createClient as supabaseServerClient, getUser as supabaseUser } from "../supabase/server";
import { authenticate, createAccount, readAccounts } from "./accounts";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, createToken, readToken } from "./session";

/**
 * Who is signed in.
 *
 * Mono has three backends for the same question. With a Supabase project it
 * is Supabase's session; with Netlify Database it is an account row in that
 * database; without either it is Mono's own — a signed cookie and a small
 * account book on disk. Everything above this module asks `getCurrentUser()`
 * and never has to know which is in play.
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
  if (isNetlifyDatabaseConfigured()) {
    return databaseUser();
  }
  return localUser();
}

/** The account a session cookie belongs to, or null. */
async function cookieAccountId(): Promise<string | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    return await readToken(token);
  } catch {
    // No request scope — a background task, not a signed-in visitor.
    return null;
  }
}

/** The account a session cookie belongs to, when the account book is a file. */
async function localUser(): Promise<AuthUser | null> {
  const id = await cookieAccountId();
  if (!id) return null;

  const account = readAccounts().find((entry) => entry.id === id);
  return account ? { id: account.id, email: account.email } : null;
}

/** The account a session cookie belongs to, when the account book is a table. */
async function databaseUser(): Promise<AuthUser | null> {
  const id = await cookieAccountId();
  if (!id) return null;

  try {
    const account = await readAccount(id);
    return account ? { id: account.id, email: account.email } : null;
  } catch (error) {
    // An account book that cannot be read means nobody is signed in — it does
    // not mean the server should fall over.
    console.error("[mono] the account book could not be read:", error);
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
    const account = isNetlifyDatabaseConfigured()
      ? await databaseCreateAccount(email, password)
      : await createAccount(email, password);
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

/** The sign-in, with a database that cannot be reached turned into a message. */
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

  try {
    const account = isNetlifyDatabaseConfigured()
      ? await databaseAuthenticate(email, password)
      : await authenticate(email, password);
    if (!account) {
      return { ok: false, error: "That email and password do not match an account." };
    }

    const store = await cookies();
    store.set(SESSION_COOKIE, await createToken(account.id), cookieOptions());
    return { ok: true, user: { id: account.id, email: account.email } };
  } catch (error) {
    // A sign-in that cannot reach the account book is a message, not a crash.
    console.error("[mono] the sign-in could not be completed:", error);
    return {
      ok: false,
      error: "The sign-in could not be completed. Please try again in a moment.",
    };
  }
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
