import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { isSupabaseConfigured } from "@/lib/supabase/mode";

export const metadata: Metadata = {
  title: "Sign in — Mono",
};

export default function LoginPage() {
  return (
    <>
      <div className="eyebrow">Sign in</div>
      <h1 className="auth-title">Your research desk.</h1>
      <p className="auth-deck">
        Every company you have researched, with the people behind it — contacts, verification and
        the sources each one came from.
      </p>

      <AuthForm mode="signin" />

      <div className="auth-foot">
        <span>No account yet?</span>
        <Link className="link" href="/signup">
          Create one
        </Link>
      </div>

      {!isSupabaseConfigured() ? (
        <p className="hint" style={{ marginTop: 18 }}>
          Mono is running locally on this machine. Accounts are held here, and each one keeps its
          own directory of contacts.
        </p>
      ) : null}
    </>
  );
}
