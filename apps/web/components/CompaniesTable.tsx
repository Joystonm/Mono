"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowIcon, DownloadIcon, ExternalIcon, SearchIcon } from "./Icons";
import { SampleBadge } from "./SampleBadge";

export type CompanyRow = {
  id: string;
  name: string;
  domain: string;
  website: string;
  industry: string;
  role: string;
  contacts: number;
  pocs: number;
  verified: number;
  /** True when this account is the one whose research is on file. */
  mine: boolean;
  sample: boolean;
};

export function CompaniesTable({ rows }: { rows: CompanyRow[] }) {
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      [row.name, row.domain, row.industry, row.role]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [rows, query]);

  return (
    <div className="card">
      <div className="card-body tight row" style={{ gap: 10 }}>
        <div style={{ position: "relative", flex: "1 1 260px", maxWidth: 420 }}>
          <span
            style={{
              position: "absolute",
              left: 11,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-faint)",
              pointerEvents: "none",
            }}
          >
            <SearchIcon size={15} />
          </span>
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            placeholder="Search companies, industries or roles…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Link className="btn btn-sm" href="/">
          New research
          <ArrowIcon size={13} />
        </Link>
      </div>

      {visible.length === 0 ? (
        <div className="empty">
          <div className="empty-title">
            {rows.length === 0 ? "No saved companies yet" : "Nothing matches that search"}
          </div>
          <div className="hint">
            {rows.length === 0
              ? "Run a research scan to build your first contact directory."
              : "Try a different name, industry or role."}
          </div>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table table-auto">
            <thead>
              <tr>
                <th>Company</th>
                <th>Industry</th>
                <th>Role analysed</th>
                <th className="num">Contacts</th>
                <th className="num">POCs</th>
                <th className="num">Verified</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="row" style={{ gap: 10 }}>
                      <span className="avatar avatar-sm">{row.name.slice(0, 2).toUpperCase()}</span>
                      <div>
                        <div className="row" style={{ gap: 6 }}>
                          <Link className="link" href={`/companies/${row.id}`}>
                            {row.name}
                          </Link>
                          {row.sample ? <SampleBadge /> : null}
                          {row.mine ? (
                            <span
                              className="badge badge-mine"
                              title="Your research — the directory is shared, so this is the copy you brought"
                            >
                              Yours
                            </span>
                          ) : null}
                        </div>
                        <a
                          className="hint row"
                          style={{ gap: 4 }}
                          href={row.website}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {row.domain}
                          <ExternalIcon size={11} />
                        </a>
                      </div>
                    </div>
                  </td>
                  <td className="hint">
                    {row.industry ? (
                      <span className="clamp-2" title={row.industry}>
                        {row.industry}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="hint">
                    {row.role ? (
                      <span className="clamp-2" title={row.role}>
                        {row.role}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="num">{row.contacts}</td>
                  <td className="num">{row.pocs}</td>
                  <td className="num">{row.verified}</td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                      <a
                        className="btn btn-ghost btn-sm"
                        href={`/api/companies/${row.id}/export`}
                        title="Export contacts as CSV"
                        aria-label={`Export ${row.name} contacts as CSV`}
                      >
                        <DownloadIcon size={13} />
                      </a>
                      <Link className="btn btn-sm" href={`/companies/${row.id}/contacts`}>
                        Contacts
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 ? (
        <div className="card-foot hint">
          Showing {visible.length} of {rows.length} companies
        </div>
      ) : null}
    </div>
  );
}
