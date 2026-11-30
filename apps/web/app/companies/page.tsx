import { CompaniesTable, type CompanyRow } from "@/components/CompaniesTable";
import { BuildingIcon, ShieldIcon, TargetIcon, UsersIcon } from "@/components/Icons";
import { listCompanies } from "@/lib/mono/store";

export const dynamic = "force-dynamic";

export default function CompaniesPage() {
  const records = listCompanies();
  const hasSamples = records.some((record) => record.sample);

  const rows: CompanyRow[] = records.map((record) => {
    const company = record.company;
    return {
      id: company.id,
      name: company.name,
      domain: company.domain,
      website: company.website,
      industry: company.industry ?? "",
      role: company.jobProfile?.title ?? "",
      contacts: record.contacts.length,
      pocs: record.contacts.filter((contact) => contact.pocRelevant).length,
      verified: record.contacts.filter((contact) => contact.verification === "verified").length,
      updatedAt: company.updatedAt,
      sample: Boolean(record.sample),
    };
  });

  const totals = rows.reduce(
    (acc, row) => ({
      contacts: acc.contacts + row.contacts,
      pocs: acc.pocs + row.pocs,
      verified: acc.verified + row.verified,
      live: acc.live + (row.sample ? 0 : 1),
    }),
    { contacts: 0, pocs: 0, verified: 0, live: 0 },
  );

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

      {rows.length > 0 ? (
        <div className="stat-grid">
          <div className="stat-tile">
            <div className="stat-tile-top">
              <BuildingIcon size={14} />
              Companies
            </div>
            <div className="stat-tile-value num">{rows.length}</div>
            <div className="stat-tile-note">
              {totals.live} from live research{totals.live < rows.length ? ", rest sample" : ""}
            </div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">
              <UsersIcon size={14} />
              Contacts
            </div>
            <div className="stat-tile-value num">{totals.contacts}</div>
            <div className="stat-tile-note">Across every saved directory</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">
              <TargetIcon size={14} />
              Points of contact
            </div>
            <div className="stat-tile-value num">{totals.pocs}</div>
            <div className="stat-tile-note">Ranked against the analysed role</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">
              <ShieldIcon size={14} />
              Verified
            </div>
            <div className="stat-tile-value num">{totals.verified}</div>
            <div className="stat-tile-note">Public page plus mail routing</div>
          </div>
        </div>
      ) : null}

      <CompaniesTable rows={rows} />
    </div>
  );
}
