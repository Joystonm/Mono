import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isServiceRoleConfigured, supabaseServiceRoleKey, supabaseUrl } from "./mode";

/**
 * The service-role client.
 *
 * It bypasses row-level security, so it must never reach the browser —
 * this module is imported by server code only. Three things need it:
 *
 * - the agent, which writes research straight to the database;
 * - the import, which copies the bundled research into a new account;
 * - the watchdog, which watches every user's runs at once.
 */
let cached: SupabaseClient | null = null;

export function adminClient(): SupabaseClient | null {
  if (!isServiceRoleConfigured()) return null;

  if (!cached) {
    cached = createClient(supabaseUrl()!, supabaseServiceRoleKey()!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
