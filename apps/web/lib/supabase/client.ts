"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "./mode";

/**
 * The browser's Supabase client.
 *
 * Used by the sign-in and sign-up forms. It is a browser client because
 * the forms submit from the page; the session cookie it writes is what
 * the server reads back.
 */
export function createClient() {
  const url = supabaseUrl();
  const key = supabaseAnonKey();
  if (!url || !key) {
    throw new Error("Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY.");
  }
  return createBrowserClient(url, key);
}
