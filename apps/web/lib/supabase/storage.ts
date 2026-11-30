import { adminClient } from "./admin";
import { bucketName } from "./mode";

/**
 * Mono's private storage bucket.
 *
 * One bucket, two prefixes under the owner's id: `<user id>/jobs/…` for
 * uploaded job listings and `<user id>/exports/…` for saved CSV snapshots.
 * Nothing in it is public — the dashboard hands the agent a short-lived
 * signed URL instead, so an upload is readable by exactly one run and then
 * expires.
 */

/** Listing formats the agent can read as text. */
export const LISTING_EXTENSIONS = [".txt", ".md", ".html", ".htm"] as const;

/** The lower-cased extension of a file name, including the dot. */
export function listingExtension(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  if (index === -1) return "";
  return fileName.slice(index).toLowerCase();
}

/**
 * Stores a listing and returns the path it now lives at.
 *
 * The owner's id is the first folder in the path, which is what the storage
 * policy in `supabase/schema.sql` checks.
 */
export async function uploadListing(
  userId: string,
  fileName: string,
  body: Buffer,
  contentType: string,
): Promise<string> {
  const supabase = adminClient();
  if (!supabase) throw new Error("Supabase Storage is not configured.");

  const safe = fileName.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+/, "").slice(-80) || "listing";
  const path = `${userId}/jobs/${Date.now()}-${safe}`;

  const { error } = await supabase.storage
    .from(bucketName())
    .upload(path, body, { contentType, upsert: false });

  if (error) throw new Error(error.message);
  return path;
}

/**
 * A short-lived URL the agent can fetch.
 *
 * The agent's `fetch_page` reads any https URL, so a signed Supabase URL is
 * all that stands between an uploaded listing and the job-analysis step.
 */
export async function signedUrl(path: string, expiresIn = 900): Promise<string | null> {
  const supabase = adminClient();
  if (!supabase) return null;

  const { data, error } = await supabase.storage.from(bucketName()).createSignedUrl(path, expiresIn);
  if (error) return null;
  return data?.signedUrl ?? null;
}
