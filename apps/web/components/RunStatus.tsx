"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ResearchRun } from "@mono/types";
import { CheckIcon, ExternalIcon } from "./Icons";

interface CompanySummary {
  id: string;
  name: string;
  domain: string;
  industry?: string;
  contactCount: number;
  pocCount: number;
}

const STATUS_LABEL: Record<string, string> = {
  queued: "Queued",
  running: "Researching",
  completed: "Complete",
  failed: "Failed",
};

export function RunStatus({ initial }: { initial: ResearchRun }) {
  const [run, setRun] = useState<ResearchRun>(initial);
  const [company, setCompany] = useState<CompanySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nudging, setNudging] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const response = await fetch(`/api/runs/${initial.id}`, { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json();
        if (cancelled) return;
        setRun(payload.run);
        setCompany(payload.company ?? null);
      } catch {
        /* keep the last known state */
      }
    }

    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [initial.id]);

  async function nudge() {
    setNudging(true);
    setError(null);
    try {
      const response = await fetch(`/api/runs/${initial.id}/continue`, { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) setError(payload.error ?? "The agent could not be nudged.");
    } catch {
      setError("The agent could not be nudged.");
    } finally {
      setNudging(false);
    }
  }

  const finished = run.status === "completed" || run.status === "failed";

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <div className="row">
            <span className={`badge badge-${run.status === "failed" ? "invalid" : run.status === "completed" ? "verified" : "role"}`}>
              {run.status === "running" ? <span className="spinner spinner-dark" /> : null}
              {STATUS_LABEL[run.status] ?? run.status}
            </span>
            <span className="hint mono">{run.id}</span>
          </div>
          {run.status === "running" ? (
            <button className="btn btn-sm" onClick={nudge} disabled={nudging}>
              {nudging ? "Nudging…" : "Nudge the agent"}
            </button>
          ) : null}
        </div>

        <div className="card-body stack">
          <div className="kv">
            <dt>Job listing</dt>
            <dd>
              <a className="link" href={run.jobUrl} target="_blank" rel="noreferrer">
                {run.jobUrl}
                <ExternalIcon size={12} />
              </a>
            </dd>
            <dt>Company</dt>
            <dd>
              <a className="link" href={run.companyUrl} target="_blank" rel="noreferrer">
                {run.companyUrl}
                <ExternalIcon size={12} />
              </a>
            </dd>
            <dt>Started</dt>
            {/* The server's timezone and the browser's can differ, which React
                reports as a hydration mismatch. The browser's own format wins
                on the next poll. */}
            <dd suppressHydrationWarning>{new Date(run.createdAt).toLocaleString()}</dd>
          </div>

          {error ? (
            <div className="banner banner-error">
              <span>{error}</span>
            </div>
          ) : null}

          {run.error ? (
            <div className="banner banner-error">
              <span>{run.error}</span>
            </div>
          ) : null}

          <div>
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              Pipeline
            </div>
            <ul className="list-reset stack" style={{ gap: 12 }}>
              {(run.steps ?? []).map((step, index) => (
                <li key={`${step.at}-${index}`} className="row" style={{ alignItems: "flex-start" }}>
                  <span className="avatar avatar-sm" style={{ background: "#f2f4f7", color: "var(--text-muted)" }}>
                    {index + 1}
                  </span>
                  <div>
                    <div style={{ fontWeight: 550 }}>{step.label}</div>
                    {step.note ? <div className="hint">{step.note}</div> : null}
                  </div>
                </li>
              ))}
              {!finished ? (
                <li className="row" style={{ alignItems: "flex-start" }}>
                  <span className="avatar avatar-sm" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                    <span className="spinner spinner-dark" />
                  </span>
                  <div>
                    <div style={{ fontWeight: 550 }} className="pulse">
                      Research in progress
                    </div>
                    <div className="hint">
                      The eve agent is reading pages, verifying addresses and ranking contacts.
                    </div>
                  </div>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      </div>

      {company ? (
        <div className="card">
          <div className="card-head">
            <div className="section-title" style={{ margin: 0 }}>
              {company.name}
            </div>
            <Link className="btn btn-sm btn-primary" href={`/companies/${company.id}`}>
              Open company
            </Link>
          </div>
          <div className="card-body">
            <div className="row" style={{ gap: 28 }}>
              <div className="stat">
                <div className="stat-value num">{company.contactCount}</div>
                <div className="stat-label">contacts</div>
              </div>
              <div className="stat">
                <div className="stat-value num">{company.pocCount}</div>
                <div className="stat-label">points of contact</div>
              </div>
              <div className="stat">
                <div className="stat-value num">{company.domain}</div>
                <div className="stat-label">domain</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
