"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SparkIcon } from "./Icons";

export function ResearchForm({
  stacked = false,
  allowUpload = false,
}: {
  stacked?: boolean;
  allowUpload?: boolean;
}) {
  const router = useRouter();
  const [jobUrl, setJobUrl] = useState("");
  const [companyUrl, setCompanyUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      let jobPath: string | undefined;

      if (file) {
        const body = new FormData();
        body.append("file", file);
        const uploaded = await fetch("/api/job-listings", { method: "POST", body });
        const payload = await uploaded.json().catch(() => ({}));
        if (!uploaded.ok) {
          setError(payload.error ?? "The listing could not be uploaded.");
          setBusy(false);
          return;
        }
        jobPath = payload.path;
      }

      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobUrl: jobPath ? undefined : jobUrl, jobPath, companyUrl }),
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
              required={!file}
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

        {allowUpload ? (
          <>
            <div className="form-or">or</div>
            <div className="field">
              <label className="label" htmlFor="jobFile">
                Upload the listing
              </label>
              <input
                id="jobFile"
                ref={fileInput}
                className="input"
                type="file"
                accept=".txt,.md,.html,.htm,text/plain,text/markdown,text/html"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
              <div className="hint">
                {file
                  ? `Mono will read ${file.name} instead of the URL.`
                  : "A .txt, .md or .html listing. It is stored privately and read through a link that expires."}
              </div>
            </div>
          </>
        ) : null}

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
