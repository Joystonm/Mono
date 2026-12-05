import { isNetlifyDatabaseConfigured } from "../netlify/mode";
import { isSupabaseStoreConfigured } from "../supabase/mode";

/**
 * Where Mono keeps its research.
 *
 * Three arrangements, one interface above them:
 *
 * - **files** — plain JSON under `data/`. The default: a fresh clone runs
 *   with `npm install && npm run dev` and nothing else.
 * - **netlify** — Netlify Database, the Postgres Netlify provisions for a
 *   deployment. This is what a deployed site uses.
 * - **supabase** — Supabase's Postgres, for a site that would rather keep
 *   its research there. Only when the project is given the service-role key.
 *
 * Identity is a separate question. Supabase Auth can be the sign-in while
 * the research lives in the Netlify Database: a deployment can have both
 * configured, and then the research is in Netlify's Postgres and the
 * accounts are Supabase's. So the store is chosen here, and the sign-in is
 * chosen by `lib/auth/user.ts`, which prefers Supabase when it is
 * configured and falls back to Mono's own accounts.
 *
 * Everything that branches on the arrangement asks here, so the pages and the
 * research pipeline never have to think about it.
 */
export type StoreMode = "files" | "supabase" | "netlify";

export function storeMode(): StoreMode {
  // The Netlify Database wins when it is there: it is the primitive the
  // deployment is built on, and a Supabase project configured for sign-in
  // should not quietly take the research with it.
  if (isNetlifyDatabaseConfigured()) return "netlify";
  // A Supabase project with the two auth keys is the sign-in, not the store.
  // Its own tables hold the research only when the service-role key says so.
  if (isSupabaseStoreConfigured()) return "supabase";
  return "files";
}

/** True when the research lives in a database rather than in files. */
export function hasDatabase(): boolean {
  return storeMode() !== "files";
}
