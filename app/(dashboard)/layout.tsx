import { redirect } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { getCurrentUser } from "@/lib/auth/user";

/**
 * The dashboard shell: the sidebar beside the working area.
 *
 * Everything under `(dashboard)` gets it — the pages, and nothing else.
 * The route group does not change a single URL: `/`, `/companies`,
 * `/contacts` and `/runs` are exactly where they were.
 *
 * It is also where the dashboard is kept behind a sign-in. The check lives
 * here rather than in the proxy because the local session is signed with a
 * secret Mono keeps on disk, and the proxy runs on the Edge runtime where
 * the filesystem is not available. With a Supabase project the proxy
 * redirects as well; this is the backstop.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="shell">
      <Sidebar />
      <main className="main">
        <div className="container">{children}</div>
      </main>
    </div>
  );
}
