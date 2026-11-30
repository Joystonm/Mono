import { listCompanies } from "@/lib/mono/store";
import { Nav } from "./Nav";

export function Sidebar() {
  const companies = listCompanies();
  const contacts = companies.reduce((total, record) => total + record.contacts.length, 0);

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
      <Nav companyCount={companies.length} />

      <div className="nav-label">Coverage</div>
      <div style={{ padding: "2px 10px 0" }}>
        <div className="stat">
          <div className="stat-value num">{companies.length}</div>
          <div className="stat-label">
            {companies.length === 1 ? "company" : "companies"} researched
          </div>
        </div>
        <div className="stat" style={{ marginTop: 10 }}>
          <div className="stat-value num">{contacts}</div>
          <div className="stat-label">contacts on file</div>
        </div>
      </div>

      <div className="sidebar-foot">
        <span className="dot" />
        <span>eve agent · research pipeline</span>
      </div>
    </aside>
  );
}
