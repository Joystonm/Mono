import { isNetlifyDatabaseConfigured } from "../netlify/mode";
import { isSupabaseConfigured } from "../supabase/mode";

/**
 * Where Mono keeps its research.
 *
 * Three arrangements, one interface above them:
 *
 * - **files** — plain JSON under `data/`. The default: a fresh clone runs
 *   with `npm install && npm run dev` and nothing else.
 * - **supabase** — Supabase's Postgres, with Supabase Auth in front of it.
 * - **netlify** — Netlify Database, the Postgres Netlify provisions for a
 *   deployment. This is what a deployed site uses.
 *
 * Everything that branches on the arrangement asks here, so the pages and the
 * research pipeline never have to think about it.
 */
export type StoreMode = "files" | "supabase" | "netlify";

export function storeMode(): StoreMode {
  if (isSupabaseConfigured()) return "supabase";
  if (isNetlifyDatabaseConfigured()) return "netlify";
  return "files";
}

/** True when the research lives in a database rather than in files. */
export function hasDatabase(): boolean {
  return storeMode() !== "files";
}
