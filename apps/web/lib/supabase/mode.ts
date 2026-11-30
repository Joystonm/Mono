/**
 * Which mode Mono is running in.
 *
 * Mono has two modes, and the difference is only about where the
 * research lives:
 *
 * - **Local** (no Supabase keys): the research is JSON on disk, there is
 *   no sign-in, and a fresh clone runs with `npm install && npm run dev`.
 * - **Supabase** (keys present): accounts, a Postgres database and a
 *   private storage bucket. Each user sees only their own research.
 *
 * Everything that branches on the mode asks here, so the rest of the app
 * never has to think about it.
 */

export function supabaseUrl(): string | null {
  const value = process.env.SUPABASE_URL?.trim();
  return value ? value.replace(/\/$/, "") : null;
}

export function supabaseAnonKey(): string | null {
  const value = process.env.SUPABASE_ANON_KEY?.trim();
  return value || null;
}

export function supabaseServiceRoleKey(): string | null {
  const value = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return value || null;
}

/** True when Mono has a Supabase project to talk to. */
export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}

/**
 * True when the agent may write to Postgres.
 *
 * This needs the service role key, which only ever lives on the server:
 * the agent writes research straight to the database so a run lands even
 * if nobody is looking at the dashboard.
 */
export function isServiceRoleConfigured(): boolean {
  return Boolean(supabaseUrl() && supabaseServiceRoleKey());
}

/** The private bucket that holds uploaded listings and saved snapshots. */
export function bucketName(): string {
  return process.env.SUPABASE_BUCKET?.trim() || "mono-files";
}
