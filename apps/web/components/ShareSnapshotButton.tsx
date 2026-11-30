"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, ExternalIcon } from "./Icons";

/**
 * Turns a directory into a link.
 *
 * The CSV download is a file for the person who clicks it; this is a snapshot
 * you can send to somebody else. It expires in a week, and it is never public.
 */
export function ShareSnapshotButton({ companyId }: { companyId: string }) {
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/exports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ companyId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "The snapshot could not be created.");
      setUrl(String(data.url ?? ""));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The snapshot could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const area = document.createElement("textarea");
      area.value = url;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  if (url) {
    return (
      <div className="stack" style={{ gap: 6, maxWidth: 360 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="label" style={{ margin: 0 }}>
            Snapshot link · valid 7 days
          </span>
          <button className="btn btn-ghost btn-sm" onClick={copy} title="Copy the link" aria-label="Copy the link">
            {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
          </button>
        </div>
        <a
          className="link row mono"
          style={{ gap: 5, fontSize: 12, wordBreak: "break-all" }}
          href={url}
          target="_blank"
          rel="noreferrer"
        >
          {url}
          <ExternalIcon size={12} />
        </a>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 4, alignItems: "flex-end" }}>
      <button className="btn btn-ghost btn-sm" onClick={share} disabled={busy}>
        {busy ? "Preparing…" : "Share snapshot"}
      </button>
      {error ? (
        <span className="hint" style={{ color: "var(--accent)", textAlign: "right" }}>
          {error}
        </span>
      ) : null}
    </div>
  );
}
