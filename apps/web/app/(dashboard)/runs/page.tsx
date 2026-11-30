import Link from "next/link";
import { ArrowIcon } from "@/components/Icons";
import { SampleBadge } from "@/components/SampleBadge";
import { listRuns } from "@/lib/mono/repository";
import { formatDateTime, formatDuration } from "@/lib/mono/format";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, string> = {
  queued: "badge-unverified",
  running: "badge-role",
  completed: "badge-verified",
  failed: "badge-invalid",
};

export default async function RunsPage() {
  const runs = await listRuns(100);

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Research pipeline</div>
        <h1 className="page-title">Runs</h1>
        <p className="page-sub">
          Every research run, with the pipeline it went through. Open one to see the stages, the
          company it produced and the contacts it ranked.
        </p>
      </div>

      <div className="card">
        {runs.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No runs yet</div>
            <div className="hint">Start a run from the research page.</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table table-auto">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Job listing</th>
                  <th>Company</th>
                  <th className="num">Stages</th>
                  <th>Started</th>
                  <th className="num">Duration</th>
                  <th />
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
                        {run.jobUrl.replace(/^https?:\/\//, "").slice(0, 60)}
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
                    <td className="num hint">{run.steps.length}</td>
                    <td className="hint" style={{ whiteSpace: "nowrap" }}>
                      {formatDateTime(run.createdAt)}
                    </td>
                    <td className="hint num">
                      {formatDuration(run.createdAt, run.steps.at(-1)?.at ?? run.updatedAt)}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        <Link className="btn btn-sm" href={`/runs/${run.id}`}>
                          Open
                          <ArrowIcon size={13} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
