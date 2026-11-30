import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/CopyButton";
import { DownloadIcon, ExternalIcon } from "@/components/Icons";
import { VerificationBadge } from "@/components/VerificationBadge";
import { SampleBadge } from "@/components/SampleBadge";
import { readCompany } from "@/lib/mono/store";
import { formatDate } from "@/lib/mono/format";

export const dynamic = "force-dynamic";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = readCompany(id);
  if (!record) notFound();

  const { company, contacts } = record;
  const pocs = contacts
    .filter((contact) => contact.pocRelevant || (contact.relevanceScore ?? 0) >= 60)
    .sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0))
    .slice(0, 6);

  const facts: [string, string | undefined][] = [
    ["Industry", company.industry],
    ["Headcount", company.employeeCount],
    ["Headquarters", company.headquarters],
    ["Founded", company.founded],
    ["Funding", company.funding],
  ];

  return (
    <div className="stack">
      <div className="row wrap" style={{ gap: 8 }}>
        <Link className="btn btn-ghost btn-sm" href="/companies">
          ← Companies
        </Link>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
            <span className="avatar avatar-lg">{initials(company.name)}</span>
            <div style={{ flex: "1 1 320px", minWidth: 260 }}>
              <h1 className="page-title" style={{ marginTop: 0 }}>
                {company.name}
              </h1>
              <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
                <a
                  className="link row"
                  style={{ gap: 4 }}
                  href={company.website}
                  target="_blank"
                  rel="noreferrer"
                >
                  {company.domain}
                  <ExternalIcon size={12} />
                </a>
                {company.jobProfile?.title ? (
                  <span className="badge badge-role">Hiring: {company.jobProfile.title}</span>
                ) : null}
                {record.sample ? <SampleBadge /> : null}
                <span className="hint">Updated {formatDate(company.updatedAt)}</span>
              </div>
              {company.description || company.summary ? (
                <p style={{ marginTop: 12, maxWidth: 720, color: "var(--text-muted)" }}>
                  {company.description || company.summary}
                </p>
              ) : null}
              {company.notes ? (
                <div className="hint" style={{ marginTop: 10, maxWidth: 720 }}>
                  {company.notes.split(/\n{2,}/).map((note, index) => (
                    <p key={index} style={{ marginTop: index === 0 ? 0 : 6 }}>
                      <strong style={{ color: "var(--text-muted)" }}>
                        {index === 0 ? "Research note:" : ""}
                      </strong>{" "}
                      {note}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <Link className="btn" href={`/companies/${company.id}/contacts`}>
                {contacts.length} contacts
              </Link>
              <a className="btn btn-ghost" href={`/api/companies/${company.id}/export`}>
                <DownloadIcon size={14} />
                CSV
              </a>
            </div>
          </div>

          {facts.some(([, value]) => value) ? (
            <div className="facts">
              {facts
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div className="stat" key={label}>
                    <div className="stat-label">{label}</div>
                    <div className="stat-value clamp-4" title={value}>
                      {value}
                    </div>
                  </div>
                ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid-2">
        <div className="stack">
          {company.jobProfile ? (
            <div className="card">
              <div className="card-head">
                <div className="section-title" style={{ margin: 0 }}>
                  Analysed role
                </div>
                <a
                  className="link row"
                  style={{ gap: 4 }}
                  href={company.jobProfile.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  listing
                  <ExternalIcon size={12} />
                </a>
              </div>
              <div className="card-body stack" style={{ gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{company.jobProfile.title}</div>
                  <div className="hint">
                    {[
                      company.jobProfile.department,
                      company.jobProfile.seniority,
                      company.jobProfile.location,
                      company.jobProfile.employmentType,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>

                {company.jobProfile.summary ? (
                  <p style={{ margin: 0, color: "var(--text-muted)" }}>{company.jobProfile.summary}</p>
                ) : null}

                {company.jobProfile.skills?.length ? (
                  <div>
                    <div className="label">Skills</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {company.jobProfile.skills.map((skill) => (
                        <span className="chip" key={skill}>
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {company.jobProfile.hiringSignals?.length ? (
                  <div>
                    <div className="label">Who is likely hiring</div>
                    <ul className="plain-list">
                      {company.jobProfile.hiringSignals.map((signal) => (
                        <li key={signal}>{signal}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {company.techStack?.length || company.products?.length ? (
            <div className="card">
              <div className="card-head">
                <div className="section-title" style={{ margin: 0 }}>
                  Stack &amp; products
                </div>
              </div>
              <div className="card-body stack" style={{ gap: 12 }}>
                {company.products?.length ? (
                  <div>
                    <div className="label">Products</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {company.products.map((product) => (
                        <span className="chip" key={product}>
                          {product}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {company.techStack?.length ? (
                  <div>
                    <div className="label">Tech stack</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {company.techStack.map((tech) => (
                        <span className="chip" key={tech}>
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {company.sources?.length ? (
            <div className="card">
              <div className="card-head">
                <div className="section-title" style={{ margin: 0 }}>
                  Sources
                </div>
                <span className="hint">{company.sources.length} pages</span>
              </div>
              <div className="card-body">
                <ul className="plain-list">
                  {company.sources.map((source) => (
                    <li key={source.url}>
                      <a className="link row" style={{ gap: 5 }} href={source.url} target="_blank" rel="noreferrer">
                        <ExternalIcon size={12} />
                        {source.label || source.url}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head">
              <div className="section-title" style={{ margin: 0 }}>
                Top points of contact
              </div>
              <Link className="btn btn-ghost btn-sm" href={`/companies/${company.id}/contacts`}>
                All {contacts.length}
              </Link>
            </div>
            <div className="card-body stack" style={{ gap: 10 }}>
              {pocs.length === 0 ? (
                <div className="hint">No contacts ranked yet.</div>
              ) : (
                pocs.map((contact) => (
                  <div className="poc-row" key={contact.id}>
                    <span className="avatar avatar-sm">{initials(contact.name)}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>{contact.name}</div>
                      <div className="hint">
                        {contact.title ?? "—"}
                        {contact.department ? ` · ${contact.department}` : ""}
                      </div>
                      {contact.relevanceReason ? (
                        <div className="hint" style={{ marginTop: 2 }}>
                          {contact.relevanceReason}
                        </div>
                      ) : null}
                    </div>
                    <div className="stack" style={{ gap: 5, alignItems: "flex-end", flexShrink: 0 }}>
                      <VerificationBadge
                        status={contact.verification}
                        confidence={contact.confidence}
                      />
                      {typeof contact.relevanceScore === "number" ? (
                        <div className="row" style={{ gap: 6 }}>
                          <span className="num" style={{ fontWeight: 600 }}>
                            {contact.relevanceScore}
                          </span>
                          <span className="meter" style={{ width: 54 }}>
                            <span style={{ width: `${contact.relevanceScore}%` }} />
                          </span>
                        </div>
                      ) : null}
                      <div className="row" style={{ gap: 4, whiteSpace: "nowrap" }}>
                        <span className="mono" style={{ fontSize: 12 }}>
                          {contact.email}
                        </span>
                        <CopyButton value={contact.email} label="email" iconOnly />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {company.hiringTeam?.length ? (
            <div className="card">
              <div className="card-head">
                <div className="section-title" style={{ margin: 0 }}>
                  Hiring team
                </div>
              </div>
              <div className="card-body">
                <ul className="plain-list">
                  {company.hiringTeam.map((member) => (
                    <li key={member}>{member}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {company.news?.length ? (
            <div className="card">
              <div className="card-head">
                <div className="section-title" style={{ margin: 0 }}>
                  Recent news
                </div>
              </div>
              <div className="card-body">
                <ul className="plain-list">
                  {company.news.map((item) => (
                    <li key={item.url}>
                      <a className="link" href={item.url} target="_blank" rel="noreferrer">
                        {item.title}
                      </a>
                      {item.date ? <span className="hint"> · {item.date}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
