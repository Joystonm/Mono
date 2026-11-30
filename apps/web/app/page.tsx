import Link from "next/link";
import { ResearchForm } from "@/components/ResearchForm";
import { ExternalIcon } from "@/components/Icons";
import { SampleBadge } from "@/components/SampleBadge";
import { listCompanies, listRuns } from "@/lib/mono/store";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, string> = {
  queued: "badge-unverified",
  running: "badge-role",
  completed: "badge-verified",
  failed: "badge-invalid",
};

export default function Home() {
  const runs = listRuns(8);
  const companies = listCompanies();

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Company contact intelligence</div>
        <h1 className="page-title">Find the people who hire for a role</h1>
        <p className="page-sub">
          Paste a job listing and the company&apos;s website. Mono&apos;s eve agents read the
          listing, research the company, discover publicly listed professional email addresses,
          verify every address against real signals, and rank the points of contact for that
          specific role.
        </p>
      </div>

      <ResearchForm />

      {runs.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <div className="section-title" style={{ margin: 0 }}>
              Recent runs
            </div>
            <span className="hint">{runs.length} most recent</span>
          </div>
          <div className="table-wrap">
            <table className="table table-auto">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Job listing</th>
                  <th>Company</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        <span className={`badge ${STATUS_BADGE[run.status] ?? "badge-unverified"}`}>
                          {run.status}
                        </span>
                        {run.sample ? <SampleBadge /> : null}
                      </div>
                    </td>
                    <td>
                      <Link className="link" href={`/runs/${run.id}`}>
                        {run.jobUrl.replace(/^https?:\/\//, "").slice(0, 64)}
                      </Link>
                    </td>
                    <td>
                      {run.companyName ? (
                        <Link className="link" href={`/companies/${run.companyId}`}>
                          {run.companyName}
                        </Link>
                      ) : (
                        <span className="hint">{run.companyUrl.replace(/^https?:\/\//, "")}</span>
                      )}
                    </td>
                    <td className="hint">{new Date(run.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {companies.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <div className="section-title" style={{ margin: 0 }}>
              Saved companies
            </div>
            <Link className="btn btn-sm" href="/companies">
              View all
            </Link>
          </div>
          <div className="table-wrap">
            <table className="table table-auto">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Role analysed</th>
                  <th>Contacts</th>
                  <th>Points of contact</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {companies.slice(0, 8).map((record) => (
                  <tr key={record.company.id}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <span className="avatar avatar-sm">
                          {record.company.name.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <div className="row" style={{ gap: 6 }}>
                            <Link className="link" href={`/companies/${record.company.id}`}>
                              {record.company.name}
                            </Link>
                            {record.sample ? <SampleBadge /> : null}
                          </div>
                          <div className="hint">{record.company.domain}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hint">{record.company.jobProfile?.title ?? "—"}</td>
                    <td className="num">{record.contacts.length}</td>
                    <td className="num">
                      {record.contacts.filter((contact) => contact.pocRelevant).length}
                    </td>
                    <td className="hint">{new Date(record.company.updatedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {runs.length === 0 && companies.length === 0 ? (
        <div className="card">
          <div className="empty">
            <div className="empty-title">No research yet</div>
            <div className="hint">
              Run your first scan above — Mono will read the listing, research the company and build
              a contact directory you can filter, rank and export.
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
