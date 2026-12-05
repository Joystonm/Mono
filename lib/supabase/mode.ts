/**
 * Which mode Mono is running in.
 *
 * A Supabase project is, by default, only the sign-in: the research lives in
 * the Netlify Database, or in files when there is no database at all. Supabase's
 * own Postgres becomes the research store only when the project is handed the
 * service-role key — the key that lets Mono read and write those rows — so
 * setting the two auth keys never moves the research by accident.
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

/**
 * True when Supabase's Postgres is the research store.
 *
 * Not the same question as "is Supabase configured": a project with the two
 * auth keys is the sign-in, and the research belongs to the Netlify Database.
 * Supabase's own tables hold the research only when the service-role key is
 * there as well, because that key is what Mono reads and writes those rows
 * with — the store bypasses the row-level security policies, and the service
 * role is what bypasses them.
 */
export function isSupabaseStoreConfigured(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey() && supabaseServiceRoleKey());
}

/** The private bucket that holds uploaded listings and saved snapshots. */
export function bucketName(): string {
  return process.env.SUPABASE_BUCKET?.trim() || "mono-files";
}
