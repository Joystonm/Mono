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
    </div>
  );
}
