"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Imports the bundled research into the signed-in account.
 *
 * The sample dataset ships with the repository; a database-backed account
 * starts empty, so the import is an explicit choice rather than a silent
 * side effect of signing up.
 */
export function ImportButton({ label = "Import the bundled research" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/import", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error ?? "The import failed.");
        setBusy(false);
        return;
      }
      router.refresh();
      setBusy(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The import failed.");
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 8, alignItems: "flex-start" }}>
      <button className="btn" type="button" onClick={run} disabled={busy}>
        {busy ? <span className="spinner" /> : null}
        {busy ? "Importing…" : label}
      </button>
      {error ? (
        <div className="banner banner-error">
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
