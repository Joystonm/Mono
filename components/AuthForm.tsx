"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * The sign-in and sign-up form.
 *
 * One component for both: the fields are the same, only the call and the
 * copy differ. The request goes to the server, which is where the session
 * cookie is written — so the form never has to know whether the account
 * lives in Supabase or in Mono's own account book.
 */
export function AuthForm({ mode }: { mode: "signin" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data?.error ?? "That did not work.");
        setBusy(false);
        return;
      }

      if (data?.needsConfirmation) {
        setNotice("Check your inbox — confirm the address, then sign in.");
        setBusy(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("The server could not be reached.");
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <div className="field">
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="input"
          placeholder="you@company.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className="field">
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
          minLength={8}
          className="input"
          placeholder="••••••••"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {mode === "signup" ? (
          <span className="hint">At least eight characters.</span>
        ) : null}
      </div>

      {error ? (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="banner banner-info" role="status">
          {notice}
        </div>
      ) : null}

      <button
        type="submit"
        className={mode === "signup" ? "btn btn-primary btn-cta" : "btn btn-primary"}
        disabled={busy}
      >
        {busy
          ? "Working…"
          : mode === "signup"
            ? "Create your account and find your next connection."
            : "Sign in"}
      </button>
    </form>
  );
}
