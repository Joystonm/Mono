"use client";

/**
 * Signs the account out.
 *
 * A plain form posting to the server keeps this working without JavaScript
 * and without a client round trip.
 */
export function SignOutButton({ label = "Sign out" }: { label?: string }) {
  return (
    <form action="/api/auth/signout" method="post">
      <button className="btn btn-ghost btn-sm" type="submit">
        {label}
      </button>
    </form>
  );
}
