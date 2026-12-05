import { CompaniesTable, type CompanyRow } from "@/components/CompaniesTable";
import { ImportButton } from "@/components/ImportButton";
import { getCurrentUser } from "@/lib/auth/user";
import { listCompanies } from "@/lib/mono/repository";
import { storeMode } from "@/lib/mono/mode";

export const dynamic = "force-dynamic";

export default async function CompaniesPage() {
  const records = await listCompanies();
  const user = await getCurrentUser();
  const hasSamples = records.some((record) => record.sample);
  const importable = storeMode() === "supabase" && records.length === 0;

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
      mine: Boolean(user && record.researchedBy === user.id),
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
          The shared directory: every company Mono has researched, whoever ran the scan. Start from
          what is already on file instead of running the same search again — open one to see the
          profile, the analysed role and the ranked points of contact.
        </p>
      </div>

      <div className="card">
        <div className="card-body stack" style={{ gap: 14 }}>
          <div>
            <div
              style={{
                fontFamily: "var(--serif)",
                fontSize: 20,
                fontWeight: 500,
                letterSpacing: "-0.012em",
                color: "var(--ink)",
              }}
            >
              A shared company directory. Better for everyone.
            </div>
            <p className="deck">
              Every company researched by a user gets added to the <strong>Companies</strong>{" "}
              section, making its discovered contacts and research available to other users too.
            </p>
            <p className="deck">
              You search for a company today. Someone else benefits from that research tomorrow.
            </p>
          </div>
          <ul className="plain-list">
            <li>
              <strong>Shared research:</strong> Previously researched companies and their available
              contacts can be explored by everyone.
            </li>
            <li>
              <strong>Fresh data:</strong> Each record stays available for 30 days from the date it
              was fetched.
            </li>
            <li>
              <strong>Automatic freshness:</strong> Once the 30-day period expires, the data is marked
              stale and can be refreshed through a new research run.
            </li>
            <li>
              <strong>Less duplicated work:</strong> No need for every user to research the same
              company from scratch.
            </li>
          </ul>
          <p className="hint" style={{ margin: 0 }}>
            The more people use it, the more useful the company directory becomes.
          </p>
        </div>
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
            <div className="stat-tile-top">Companies</div>
            <div className="stat-tile-value num">{rows.length}</div>
            <div className="stat-tile-note">
              {totals.live} from live research{totals.live < rows.length ? ", rest sample" : ""}
            </div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">Contacts</div>
            <div className="stat-tile-value num">{totals.contacts}</div>
            <div className="stat-tile-note">Across every saved directory</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">Points of contact</div>
            <div className="stat-tile-value num">{totals.pocs}</div>
            <div className="stat-tile-note">Ranked against the analysed role</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-top">Verified</div>
            <div className="stat-tile-value num">{totals.verified}</div>
            <div className="stat-tile-note">Public page plus mail routing</div>
          </div>
        </div>
      ) : null}

      {importable ? (
        <div className="card">
          <div className="card-body">
            <div className="empty" style={{ padding: "18px 0 22px" }}>
              <div className="empty-title">This account has no research yet</div>
              <div className="hint">
                Mono ships with a sample research dataset so a fresh clone has something to show.
                Import it into this account, or run a scan to replace it with live research.
              </div>
            </div>
            <ImportButton />
          </div>
        </div>
      ) : (
        <CompaniesTable rows={rows} />
      )}
    </div>
  );
}
