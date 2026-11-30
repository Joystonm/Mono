import { Sidebar } from "@/components/Sidebar";

/**
 * The dashboard shell: the sidebar beside the working area.
 *
 * Everything under `(dashboard)` gets it — the pages, and nothing else.
 * The route group does not change a single URL: `/`, `/companies`,
 * `/contacts` and `/runs` are exactly where they were.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="container">{children}</div>
      </main>
    </div>
  );
}
