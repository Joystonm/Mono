import { listCompanies, listRuns, readFailureReason } from "@/lib/mono/repository";
import { getCurrentUser } from "@/lib/auth/user";
import { Nav } from "./Nav";
import { SignOutButton } from "./SignOutButton";

export async function Sidebar() {
  const companies = await listCompanies();
  const contacts = companies.reduce((total, record) => total + record.contacts.length, 0);
  const runs = await listRuns(100);
  const user = await getCurrentUser();
  const failure = readFailureReason();

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">M</div>
        <div>
          <div className="brand-name">Mono</div>
        </div>
      </div>
      <div className="brand-sub">contact intelligence</div>

      <div className="nav-label">Workspace</div>
      <Nav companyCount={companies.length} runCount={runs.length} />

      <div className="nav-label">Coverage</div>
      <div className="sidebar-stats">
        <div className="stat">
          <div className="stat-value num">{companies.length}</div>
          <div className="stat-label">
            {companies.length === 1 ? "company" : "companies"} researched
          </div>
        </div>
        <div className="stat">
          <div className="stat-value num">{contacts}</div>
          <div className="stat-label">contacts on file</div>
        </div>
        <div className="stat">
          <div className="stat-value num">{runs.length}</div>
          <div className="stat-label">
            {runs.length === 1 ? "run" : "runs"} so far
          </div>
        </div>
      </div>

      {failure ? (
        <div className="sidebar-warn" title={failure}>
          The live directory could not be reached. Showing the research that ships with the app.
        </div>
      ) : null}

      {user ? (
        <div className="sidebar-account" style={{ justifyContent: "flex-end" }}>
          <SignOutButton />
        </div>
      ) : null}
    </aside>
  );
}
