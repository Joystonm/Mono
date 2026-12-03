import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/user";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import { LISTING_EXTENSIONS, listingExtension, uploadListing } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A listing is text the agent reads once — there is no reason to allow more. */
const MAX_BYTES = 512 * 1024;

/**
 * Receives an uploaded job listing and stores it in the private bucket.
 *
 * The response is the path, not the contents: the caller passes that path
 * to `/api/research`, which mints a signed URL for the agent.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Uploading a listing needs Supabase Storage. Paste the listing URL instead." },
      { status: 503 },
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to upload a listing." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The upload must be a multipart form." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
  }

  const extension = listingExtension(file.name);
  if (!(LISTING_EXTENSIONS as readonly string[]).includes(extension)) {
    return NextResponse.json(
      {
        error:
          "Mono reads a listing as text: .txt, .md, .html or .htm. " +
          "For a PDF, paste the listing URL instead.",
      },
      { status: 415 },
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That listing is larger than 512 KB." }, { status: 413 });
  }

  try {
    const body = Buffer.from(await file.arrayBuffer());
    const path = await uploadListing(user.id, file.name, body, file.type || "text/plain");
    return NextResponse.json({ path, name: file.name });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "The upload failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
