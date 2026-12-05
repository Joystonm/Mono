import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { isSupabaseConfigured } from "@/lib/supabase/mode";

export const metadata: Metadata = {
  title: "Create an account — Mono",
};

export default function SignupPage() {
  return (
    <>
      <div className="eyebrow">Create an account</div>
      <h1 className="auth-title">Stop applying blindly. Start reaching out.</h1>
      <div className="auth-deck auth-copy">
        <p>Find the people behind the job listings you&apos;re interested in.</p>
        <p>
          Add a job listing and company website. Mono researches the company, discovers relevant
          hiring contacts, verifies available information, and ranks the people worth reaching out
          to.
        </p>
        <p>
          Your research also helps build a shared company directory, so others don&apos;t have to
          start from scratch.
        </p>
      </div>

      <AuthForm mode="signup" />

      <div className="auth-foot">
        <span>Already have an account?</span>
        <Link className="link" href="/login">
          Sign in
        </Link>
      </div>

      {!isSupabaseConfigured() ? (
        <p className="hint" style={{ marginTop: 18 }}>
          The research that ships with Mono is waiting on the other side — seven companies, real
          contacts, real sources.
        </p>
      ) : null}
    </>
  );
}
