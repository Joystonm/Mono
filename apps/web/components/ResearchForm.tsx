"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SparkIcon } from "./Icons";

export function ResearchForm({ stacked = false }: { stacked?: boolean }) {
  const router = useRouter();
  const [jobUrl, setJobUrl] = useState("");
  const [companyUrl, setCompanyUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobUrl, companyUrl }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(payload.error ?? "The run could not be started.");
        setBusy(false);
        return;
      }
      router.push(`/runs/${payload.runId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The run could not be started.");
      setBusy(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={submit}>
      <div className="card-head">
        <div>
          <div className="section-title" style={{ margin: 0 }}>
            New research run
          </div>
          <div className="hint">
            Mono reads the listing, researches the company, finds public professional emails and
            ranks the people most likely to hire for the role.
          </div>
        </div>
      </div>

      <div className={stacked ? "card-body form-stack" : "card-body stack"}>
        <div className={stacked ? "form-stack" : "grid-2"}>
          <div className="field">
            <label className="label" htmlFor="jobUrl">
              Job listing URL
            </label>
            <input
              id="jobUrl"
              className="input"
              type="url"
              required
              placeholder="https://boards.greenhouse.io/acme/jobs/1234"
              value={jobUrl}
              onChange={(event) => setJobUrl(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="companyUrl">
              Company website
            </label>
            <input
              id="companyUrl"
              className="input"
              type="url"
              required
              placeholder="https://acme.com"
              value={companyUrl}
              onChange={(event) => setCompanyUrl(event.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div className="banner banner-error">
            <span>{error}</span>
          </div>
        ) : null}

        <div className="row wrap" style={{ gap: 12 }}>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? <span className="spinner" /> : <SparkIcon size={15} />}
            {busy ? "Starting the pipeline…" : "Run research"}
          </button>
          <span className="hint">
            Research runs in the background — you can leave this page and come back.
          </span>
        </div>
      </div>
    </form>
  );
}
