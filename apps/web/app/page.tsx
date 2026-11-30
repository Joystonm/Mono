import Link from "next/link";
import { ResearchForm } from "@/components/ResearchForm";
import {
  ArrowIcon,
  GlobeIcon,
  ShieldIcon,
  TargetIcon,
  UsersIcon,
} from "@/components/Icons";
import { SampleBadge } from "@/components/SampleBadge";
import { VerificationBadge } from "@/components/VerificationBadge";
import { listCompanies, listRuns } from "@/lib/mono/store";
import { formatDateTime, formatDuration } from "@/lib/mono/format";

export const dynamic = "force-dynamic";

/** The points of contact with the highest fit, across every company. */
function topContacts(companies: ReturnType<typeof listCompanies>, limit = 6) {
  return companies
    .flatMap((record) =>
      record.contacts
        .filter((contact) => contact.pocRelevant && typeof contact.relevanceScore === "number")
        .map((contact) => ({ contact, company: record.company })),
    )
    .sort((a, b) => (b.contact.relevanceScore ?? 0) - (a.contact.relevanceScore ?? 0))
    .slice(0, limit);
}

export default function Home() {
  const companies = listCompanies();
  const runs = listRuns(6);
  const leaders = topContacts(companies);

  const contacts = companies.flatMap((record) => record.contacts);
  const verified = contacts.filter((contact) => contact.verification === "verified").length;
  const points = contacts.filter((contact) => contact.pocRelevant).length;
  const liveCompanies = companies.filter((record) => !record.sample).length;

  return (
    <div className="stack">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Company contact intelligence</div>
          <h1 className="hero-title">Find the people who hire for a role</h1>
          <p className="hero-sub">
            Paste a job listing and the company&apos;s website. Four eve agents read the listing,
            research the company, discover publicly listed professional email addresses, verify every
            address against real signals, and rank the people most likely to hire for that specific
            role.
          </p>
          <ul className="hero-points">
            <li>
              <ShieldIcon size={15} />
              Addresses verified against MX, Gravatar and GitHub — not guessed
            </li>
            <li>
              <GlobeIcon size={15} />
              Every contact carries the public page it was read from
            </li>
            <li>
              <TargetIcon size={15} />
              Ranked by hiring fit for the role you pasted
            </li>
          </ul>
        </div>

        <ResearchForm stacked />
      </section>

      <div className="stat-grid">
        <div className="stat-tile">
          <div className="stat-tile-top">
            <GlobeIcon size={14} />
            Companies researched
          </div>
          <div className="stat-tile-value num">{companies.length}</div>
          <div className="stat-tile-note">
            {liveCompanies} from live research{liveCompanies < companies.length ? ", the rest sample" : ""}
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">
            <UsersIcon size={14} />
            Contacts on file
          </div>
          <div className="stat-tile-value num">{contacts.length}</div>
          <div className="stat-tile-note">People and team inboxes</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">
            <TargetIcon size={14} />
            Points of contact
          </div>
          <div className="stat-tile-value num">{points}</div>
          <div className="stat-tile-note">Ranked against the analysed role</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">
            <ShieldIcon size={14} />
            Verified addresses
          </div>
          <div className="stat-tile-value num">{verified}</div>
          <div className="stat-tile-note">Seen on a public page, with mail routing</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <div className="section-title" style={{ margin: 0 }}>
              Top points of contact
            </div>
            <Link className="btn btn-ghost btn-sm" href="/contacts">
              All contacts
              <ArrowIcon size={13} />
            </Link>
          </div>
          <div className="card-body">
            {leaders.length === 0 ? (
              <div className="empty" style={{ padding: "28px 8px" }}>
                <div className="empty-title">No contacts ranked yet</div>
                <div className="hint">Run a research scan to fill this in.</div>
              </div>
            ) : (
              leaders.map(({ contact, company }) => (
                <div className="poc-line" key={contact.id}>
                  <span className="avatar avatar-sm">
                    {contact.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")
                      .toUpperCase()}
                  </span>
                  <div className="poc-line-body">
                    <div className="poc-line-name">
                      <Link className="link" href={`/companies/${company.id}`}>
                        {contact.name}
                      </Link>
                    </div>
                    <div className="poc-line-meta">
                      {contact.title ?? "—"} · {company.name}
                    </div>
                  </div>
                  <div className="poc-line-score">
                    <VerificationBadge
                      status={contact.verification}
                      confidence={contact.confidence}
                    />
                    <span className="num" style={{ fontWeight: 600, minWidth: 22 }}>
                      {contact.relevanceScore}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="section-title" style={{ margin: 0 }}>
              Recent runs
            </div>
            <Link className="btn btn-ghost btn-sm" href="/runs">
              All runs
              <ArrowIcon size={13} />
            </Link>
          </div>
          <div className="card-body">
            {runs.length === 0 ? (
              <div className="empty" style={{ padding: "28px 8px" }}>
                <div className="empty-title">No runs yet</div>
                <div className="hint">Start one above and it will show up here.</div>
              </div>
            ) : (
              runs.map((run) => (
                <div className="run-item" key={run.id}>
                  <span className={`run-item-dot run-dot-${run.status}`} />
                  <div className="run-item-body">
                    <div className="run-item-title">
                      <Link className="link" href={`/runs/${run.id}`}>
                        {run.jobUrl.replace(/^https?:\/\//, "")}
                      </Link>
                    </div>
                    <div className="run-item-meta">
                      {run.companyName ?? run.companyUrl.replace(/^https?:\/\//, "")} ·{" "}
                      {formatDateTime(run.createdAt)}
                    </div>
                  </div>
                  {run.sample ? <SampleBadge /> : null}
                  <span className="hint num" title="How long the run took">
                    {formatDuration(run.createdAt, run.steps.at(-1)?.at ?? run.updatedAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="section-title" style={{ margin: 0 }}>
            Saved companies
          </div>
          <Link className="btn btn-sm" href="/companies">
            View all
            <ArrowIcon size={13} />
          </Link>
        </div>
        <div className="card-body">
          {companies.length === 0 ? (
            <div className="empty">
              <div className="empty-title">No research yet</div>
              <div className="hint">
                Run your first scan above — Mono will read the listing, research the company and
                build a contact directory you can filter, rank and export.
              </div>
            </div>
          ) : (
            <div className="company-grid">
              {companies.map((record) => {
                const company = record.company;
                const pocCount = record.contacts.filter((contact) => contact.pocRelevant).length;
                const verifiedCount = record.contacts.filter(
                  (contact) => contact.verification === "verified",
                ).length;

                return (
                  <article className="company-card" key={company.id}>
                    <div className="company-card-head">
                      <span className="avatar avatar-lg">
                        {company.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="company-card-title">
                          <Link href={`/companies/${company.id}`}>{company.name}</Link>
                          {record.sample ? <SampleBadge /> : null}
                        </div>
                        <div className="company-card-meta">{company.domain}</div>
                      </div>
                    </div>

                    <div className="company-card-role">
                      <strong style={{ color: "var(--text)", fontWeight: 600 }}>
                        {company.jobProfile?.title ?? "No role analysed"}
                      </strong>
                    </div>

                    <div className="company-card-stats">
                      <div className="company-card-stat">
                        <span className="company-card-stat-value num">{record.contacts.length}</span>
                        <span className="company-card-stat-label">Contacts</span>
                      </div>
                      <div className="company-card-stat">
                        <span className="company-card-stat-value num">{pocCount}</span>
                        <span className="company-card-stat-label">POCs</span>
                      </div>
                      <div className="company-card-stat">
                        <span className="company-card-stat-value num">{verifiedCount}</span>
                        <span className="company-card-stat-label">Verified</span>
                      </div>
                    </div>

                    <div className="company-card-actions">
                      <Link className="btn btn-sm" href={`/companies/${company.id}`}>
                        Open profile
                      </Link>
                      <Link className="btn btn-ghost btn-sm" href={`/companies/${company.id}/contacts`}>
                        Directory
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
