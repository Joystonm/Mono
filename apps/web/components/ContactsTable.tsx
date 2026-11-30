"use client";

import { useMemo, useState } from "react";
import type { Contact, VerificationStatus } from "@mono/types";
import { departmentsOf, filterContacts } from "@/lib/mono/filter";
import { CopyButton } from "./CopyButton";
import { DownloadIcon, ExternalIcon, SearchIcon } from "./Icons";
import { SampleBadge } from "./SampleBadge";
import { VerificationBadge } from "./VerificationBadge";

type ContactRow = Contact & { companyName?: string; sample?: boolean };

type SortKey = "name" | "title" | "relevance" | "confidence" | "department";

const VERIFICATIONS: { value: VerificationStatus | "all"; label: string }[] = [
  { value: "all", label: "Any status" },
  { value: "verified", label: "Verified" },
  { value: "likely", label: "Likely" },
  { value: "unverified", label: "Unverified" },
  { value: "role", label: "Team inbox" },
  { value: "invalid", label: "Invalid" },
];

/**
 * The directory column is narrow, so it shows the trading name on its own:
 * "Cursor (Anysphere, Inc.)" becomes "Cursor". The legal name stays in the
 * tooltip.
 */
function shortCompany(name?: string) {
  if (!name) return "—";
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}

export function ContactsTable({
  contacts,
  showCompany = false,
  csvHref,
  companyOptions = [],
}: {
  contacts: ContactRow[];
  showCompany?: boolean;
  csvHref?: string;
  companyOptions?: { id: string; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("all");
  const [verification, setVerification] = useState<VerificationStatus | "all">("all");
  const [pocOnly, setPocOnly] = useState(false);
  const [companyId, setCompanyId] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("relevance");
  const [descending, setDescending] = useState(true);

  const departments = useMemo(() => departmentsOf(contacts), [contacts]);

  const rows = useMemo(() => {
    const filtered = filterContacts(contacts, {
      query,
      department: department === "all" ? undefined : department,
      verification,
      pocOnly,
      companyId: companyId === "all" ? undefined : companyId,
    });

    const direction = descending ? -1 : 1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "name":
          return direction * a.name.localeCompare(b.name);
        case "title":
          return direction * (a.title ?? "").localeCompare(b.title ?? "");
        case "department":
          return direction * (a.department ?? "").localeCompare(b.department ?? "");
        case "relevance":
          return direction * ((a.relevanceScore ?? -1) - (b.relevanceScore ?? -1));
        case "confidence":
          return direction * ((a.confidence ?? 0) - (b.confidence ?? 0));
        default:
          return 0;
      }
    });
  }, [contacts, query, department, verification, pocOnly, companyId, sortKey, descending]);

  function sort(next: SortKey) {
    if (next === sortKey) {
      setDescending((value) => !value);
      return;
    }
    setSortKey(next);
    setDescending(next !== "name");
  }

  const arrow = (key: SortKey) => (sortKey === key ? (descending ? " ↓" : " ↑") : "");

  return (
    <div className="stack">
      <div className="card">
        <div className="card-body stack" style={{ gap: 14 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <div style={{ position: "relative", flex: "1 1 210px", minWidth: 200 }}>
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
                placeholder="Search name, title, email, department…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            <select
              className="input"
              style={{ width: "auto", maxWidth: 150 }}
              value={verification}
              onChange={(event) => setVerification(event.target.value as VerificationStatus | "all")}
            >
              {VERIFICATIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {departments.length > 1 ? (
              <select
                className="input"
                style={{ width: "auto", maxWidth: 185 }}
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
              >
                <option value="all">All departments</option>
                {departments.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            ) : null}

            {companyOptions.length > 1 ? (
              <select
                className="input"
                style={{ width: "auto", maxWidth: 175 }}
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
              >
                <option value="all">All companies</option>
                {companyOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            ) : null}

            <button
              className={`chip chip-button${pocOnly ? " active" : ""}`}
              onClick={() => setPocOnly((value) => !value)}
            >
              Points of contact only
            </button>

            {csvHref ? (
              <a className="btn btn-sm" href={csvHref}>
                <DownloadIcon size={14} />
                Export CSV
              </a>
            ) : null}
          </div>

        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className={`table${showCompany ? "" : " table-narrow"}`}>
            <thead>
              <tr>
                <th className="col-name">
                  <button className="btn btn-ghost btn-sm" onClick={() => sort("name")}>
                    Name{arrow("name")}
                  </button>
                </th>
                <th className="col-title">
                  <button className="btn btn-ghost btn-sm" onClick={() => sort("title")}>
                    Title{arrow("title")}
                  </button>
                </th>
                {showCompany ? <th className="col-company">Company</th> : null}
                <th className="col-dept">
                  <button className="btn btn-ghost btn-sm" onClick={() => sort("department")}>
                    Department{arrow("department")}
                  </button>
                </th>
                <th className="col-email">Email</th>
                <th className="col-verify">Verification</th>
                <th className="col-fit">
                  <button className="btn btn-ghost btn-sm" onClick={() => sort("relevance")}>
                    POC fit{arrow("relevance")}
                  </button>
                </th>
                <th className="col-why">Why</th>
                <th className="col-source">Source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((contact) => (
                <tr key={contact.id}>
                  <td className="col-name">
                    <div className="row" style={{ gap: 10 }}>
                      <span className="avatar avatar-sm">
                        {contact.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      <div>
                        <div style={{ fontWeight: 600 }}>{contact.name}</div>
                        {contact.location ? (
                          <div className="hint clamp-2" title={contact.location}>
                            {contact.location}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="col-title">
                    {contact.title ? (
                      <span className="clamp-2" title={contact.title}>
                        {contact.title}
                      </span>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                  {showCompany ? (
                    <td className="col-company">
                      <div title={contact.companyName}>{shortCompany(contact.companyName)}</div>
                      {contact.sample ? <SampleBadge /> : null}
                    </td>
                  ) : null}
                  <td className="col-dept">
                    {contact.department ? (
                      <span className="clamp-2" title={contact.department}>
                        {contact.department}
                      </span>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                  <td className="col-email">
                    <div className="row" style={{ gap: 6 }}>
                      <span className="mono">
                        {contact.email.split("@")[0]}@<wbr />
                        {contact.email.split("@").slice(1).join("@")}
                      </span>
                      <CopyButton value={contact.email} label="email" iconOnly />
                    </div>
                  </td>
                  <td className="col-verify">
                    <VerificationBadge status={contact.verification} />
                    {contact.signals?.length || typeof contact.confidence === "number" ? (
                      <div
                        className="hint clamp-1"
                        style={{ marginTop: 3 }}
                        title={[
                          typeof contact.confidence === "number"
                            ? `Confidence ${Math.round(contact.confidence * 100)}%`
                            : null,
                          contact.signals?.join(" · "),
                        ]
                          .filter(Boolean)
                          .join(" — ")}
                      >
                        {typeof contact.confidence === "number"
                          ? `${Math.round(contact.confidence * 100)}% · `
                          : ""}
                        {contact.signals?.join(" · ")}
                      </div>
                    ) : null}
                  </td>
                  <td className="col-fit">
                    {typeof contact.relevanceScore === "number" ? (
                      <div className="stack" style={{ gap: 4, alignItems: "flex-start" }}>
                        <div className="row" style={{ gap: 8 }}>
                          <span className="num" style={{ fontWeight: 600, minWidth: 24 }}>
                            {contact.relevanceScore}
                          </span>
                          <span className="meter" style={{ width: 44 }}>
                            <span style={{ width: `${contact.relevanceScore}%` }} />
                          </span>
                        </div>
                        {contact.pocRelevant ? <span className="badge badge-poc">POC</span> : null}
                      </div>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                  <td className="col-why">
                    {contact.relevanceReason ? (
                      <span className="clamp-3" title={contact.relevanceReason}>
                        {contact.relevanceReason}
                      </span>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                  <td className="col-source">
                    {contact.sourceUrl ? (
                      <a
                        className="link row"
                        style={{ gap: 4 }}
                        href={contact.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalIcon size={12} />
                        source
                      </a>
                    ) : (
                      <span className="hint">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={showCompany ? 9 : 8}>
                    <div className="empty">
                      <div className="empty-title">No contacts match those filters</div>
                      <div className="hint">Try clearing the search or the department filter.</div>
                    </div>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="card-foot hint">
          Showing {rows.length} of {contacts.length} contacts
          {contacts.length !== rows.length ? " · filters applied" : ""}
        </div>
      </div>
    </div>
  );
}
