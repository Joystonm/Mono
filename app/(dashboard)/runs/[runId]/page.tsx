import { notFound } from "next/navigation";
import { RunStatus } from "@/components/RunStatus";
import { SampleBadge } from "@/components/SampleBadge";
import { readRun } from "@/lib/mono/repository";

export const dynamic = "force-dynamic";

export default async function RunPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const run = await readRun(runId);
  if (!run) notFound();

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Research run</div>
        <div className="row" style={{ gap: 8 }}>
          <h1 className="page-title">Live pipeline</h1>
          {run.sample ? <SampleBadge /> : null}
        </div>
        <p className="page-sub">
          Mono&apos;s agents work through the listing, the company, the contacts and the ranking in
          parallel. This page updates as the run progresses.
        </p>
      </div>
      <RunStatus initial={run} />

      <div className="card">
        <div className="card-body stack" style={{ gap: 14 }}>
          <div>
            <div className="eyebrow">Company contact intelligence</div>
            <div
              style={{
                fontFamily: "var(--serif)",
                fontSize: 20,
                fontWeight: 500,
                letterSpacing: "-0.012em",
                color: "var(--ink)",
                marginTop: 6,
              }}
            >
              Don&apos;t give up just because the job market is cooked. Reach out to the right
              people.
            </div>
            <p className="deck">
              Tired of applying to hundreds of jobs and hearing nothing back?
            </p>
            <p className="deck">
              Stop wasting hours searching LinkedIn, digging through company websites and guessing
              who might be hiring.
            </p>
            <p className="deck">
              Paste a job listing and the company&apos;s website. Four research agents work together
              to find the people behind that opportunity, uncover their publicly available
              professional contact details, verify them using real signals, and rank them by how
              relevant they are to the role.
            </p>
          </div>
          <div>
            <div className="label" style={{ marginBottom: 8 }}>
              What you get
            </div>
            <ul className="plain-list">
              <li>
                <strong>The right contacts:</strong> Find hiring managers, recruiters, and relevant
                decision-makers.
              </li>
              <li>
                <strong>Verified information:</strong> Contacts are backed by public sources and
                real verification signals, not random guesses.
              </li>
              <li>
                <strong>Source-backed results:</strong> Every contact includes the public page where
                the information was found.
              </li>
              <li>
                <strong>Role-specific ranking:</strong> Know who is most relevant to the position
                you&apos;re targeting.
              </li>
            </ul>
          </div>
          <p
            className="deck"
            style={{ fontWeight: 500, color: "var(--accent)", margin: 0 }}
          >
            Stop searching endlessly. Stop applying blindly. Find the right person, make the
            connection, and take your job search into your own hands.
          </p>
        </div>
      </div>
    </div>
  );
}
