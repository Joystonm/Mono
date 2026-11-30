import Link from "next/link";
import { DownloadIcon, ExternalIcon } from "@/components/Icons";
import { SampleBadge } from "@/components/SampleBadge";
import { listCompanies } from "@/lib/mono/store";

export const dynamic = "force-dynamic";

export default function CompaniesPage() {
  const companies = listCompanies();
  const hasSamples = companies.some((record) => record.sample);

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Saved companies</div>
        <h1 className="page-title">Companies</h1>
        <p className="page-sub">
          Every company Mono has researched, with the contact directory it produced. Open one to see
          the profile, the analysed role and the ranked points of contact.
        </p>
      </div>

      {hasSamples ? (
        <div className="banner banner-info">
          <span>
            Rows marked <strong>Sample</strong> ship with the repository so the dashboard has
            something to render on a fresh clone. Run a scan to replace them with live research.
          </span>
        </div>
      ) : null}

      <div className="card">
        {companies.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No saved companies yet</div>
            <div className="hint">Run a research scan to build your first contact directory.</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table-auto">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Industry</th>
                  <th>Role analysed</th>
                  <th>Contacts</th>
                  <th>POCs</th>
                  <th>Verified</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {companies.map((record) => {
                  const company = record.company;
                  return (
                    <tr key={company.id}>
                      <td>
                        <div className="row" style={{ gap: 10 }}>
                          <span className="avatar avatar-sm">{company.name.slice(0, 2).toUpperCase()}</span>
                          <div>
                            <div className="row" style={{ gap: 6 }}>
                              <Link className="link" href={`/companies/${company.id}`}>
                                {company.name}
                              </Link>
                              {record.sample ? <SampleBadge /> : null}
                            </div>
                            <a
                              className="hint row"
                              style={{ gap: 4 }}
                              href={company.website}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {company.domain}
                              <ExternalIcon size={11} />
                            </a>
                          </div>
                        </div>
                      </td>
                      <td className="hint">{company.industry ?? "—"}</td>
                      <td className="hint">{company.jobProfile?.title ?? "—"}</td>
                      <td className="num">{record.contacts.length}</td>
                      <td className="num">
                        {record.contacts.filter((contact) => contact.pocRelevant).length}
                      </td>
                      <td className="num">
                        {record.contacts.filter((contact) => contact.verification === "verified").length}
                      </td>
                      <td className="hint">{new Date(company.updatedAt).toLocaleDateString()}</td>
                      <td>
                        <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                          <a
                            className="btn btn-ghost btn-sm"
                            href={`/api/companies/${company.id}/export`}
                            title="Export contacts as CSV"
                          >
                            <DownloadIcon size={13} />
                          </a>
                          <Link className="btn btn-sm" href={`/companies/${company.id}/contacts`}>
                            Contacts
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
