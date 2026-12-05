import Link from "next/link";
import { ResearchForm } from "@/components/ResearchForm";
import { ArrowIcon, GlobeIcon, ShieldIcon, TargetIcon, UsersIcon } from "@/components/Icons";
import { SampleBadge } from "@/components/SampleBadge";
import { listCompanies, listRuns } from "@/lib/mono/repository";
import { isSupabaseConfigured } from "@/lib/supabase/mode";
import { formatDateTime, formatDuration } from "@/lib/mono/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  const companies = await listCompanies();
  const runs = await listRuns(6);

  const contacts = companies.flatMap((record) => record.contacts);
  const verified = contacts.filter((contact) => contact.verification === "verified").length;
  const points = contacts.filter((contact) => contact.pocRelevant).length;
  const liveCompanies = companies.filter((record) => !record.sample).length;

  return (
    <div className="stack">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Company contact intelligence</div>
          <h1 className="hero-title">Don&apos;t give up just because the job market is cooked.</h1>
          <p className="hero-lead">Reach out to the right people.</p>
          <p className="hero-sub">
            Tired of applying to hundreds of jobs and hearing nothing back? Stop wasting hours
            searching LinkedIn, digging through company websites and guessing who might be hiring.
          </p>
          <p className="hero-sub">
            Paste a job listing and the company&apos;s website. Four research agents work together to
            find the people behind that opportunity, uncover their publicly available professional
            contact details, verify them using real signals, and rank them by how relevant they are
            to the role.
          </p>
          <ul className="hero-points">
            <li>
              <UsersIcon size={15} />
              <span>
                <strong>The right contacts:</strong> hiring managers, recruiters and relevant
                decision-makers
              </span>
            </li>
            <li>
              <ShieldIcon size={15} />
              <span>
                <strong>Verified information:</strong> backed by public sources and real signals,
                not guesses
              </span>
            </li>
            <li>
              <GlobeIcon size={15} />
              <span>
                <strong>Source-backed results:</strong> every contact carries the public page it was
                read from
              </span>
            </li>
            <li>
              <TargetIcon size={15} />
              <span>
                <strong>Role-specific ranking:</strong> know who matters most for the role you
                pasted
              </span>
            </li>
          </ul>
        </div>

        <ResearchForm stacked allowUpload={isSupabaseConfigured()} />
      </section>

      <div className="stat-grid">
        <div className="stat-tile">
          <div className="stat-tile-top">Companies researched</div>
          <div className="stat-tile-value num">{companies.length}</div>
          <div className="stat-tile-note">
            {liveCompanies} from live research
            {liveCompanies < companies.length ? ", the rest sample" : ""}
          </div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">Contacts on file</div>
          <div className="stat-tile-value num">{contacts.length}</div>
          <div className="stat-tile-note">People and team inboxes</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">Points of contact</div>
          <div className="stat-tile-value num">{points}</div>
          <div className="stat-tile-note">Ranked against the analysed role</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-top">Verified addresses</div>
          <div className="stat-tile-value num">{verified}</div>
          <div className="stat-tile-note">Seen on a public page, with mail routing</div>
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

      <div className="card">
        <div className="card-head">
          <div className="section-title" style={{ margin: 0 }}>
            Saved companies
          </div>
          <Link className="btn btn-ghost btn-sm" href="/companies">
            View all
            <ArrowIcon size={13} />
          </Link>
        </div>
        {companies.length === 0 ? (
          <div className="card-body">
            <div className="empty">
              <div className="empty-title">No research yet</div>
              <div className="hint">
                Run your first scan above — Mono will read the listing, research the company and
                build a contact directory you can filter, rank and export.
              </div>
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table-auto">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Role</th>
                  <th className="num">Contacts</th>
                  <th className="num">POCs</th>
                  <th className="num">Verified</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {companies.map((record) => {
                  const company = record.company;
                  const pocCount = record.contacts.filter((contact) => contact.pocRelevant).length;
                  const verifiedCount = record.contacts.filter(
                    (contact) => contact.verification === "verified",
                  ).length;

                  return (
                    <tr key={company.id}>
                      <td>
                        <div className="row" style={{ gap: 8 }}>
                          <Link className="link" href={`/companies/${company.id}`}>
                            {company.name}
                          </Link>
                          {record.sample ? <SampleBadge /> : null}
                        </div>
                        <div className="hint mono">{company.domain}</div>
                      </td>
                      <td className="hint">
                        <span className="clamp-2">{company.jobProfile?.title ?? "—"}</span>
                      </td>
                      <td className="num">{record.contacts.length}</td>
                      <td className="num">{pocCount}</td>
                      <td className="num">{verifiedCount}</td>
                      <td>
                        <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                          <Link className="btn btn-ghost btn-sm" href={`/companies/${company.id}/contacts`}>
                            Directory
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
