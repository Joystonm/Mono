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
      <h1 className="auth-title">Start with a job listing.</h1>
      <p className="auth-deck">
        Paste a listing and a company site, and Mono researches the company, finds the people who
        work there and ranks the ones most likely to hire for the role.
      </p>

      <AuthForm mode="signup" />

      <div className="auth-foot">
        <span>Already have an account?</span>
        <Link className="link" href="/login">
          Sign in
        </Link>
      </div>

      {!isSupabaseConfigured() ? (
        <p className="hint" style={{ marginTop: 18 }}>
          The research that ships with Mono is waiting on the other side — six companies, real
          contacts, real sources.
        </p>
      ) : null}
    </>
  );
}
