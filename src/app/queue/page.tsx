import { Landmark, Send } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { NeedsYou } from "@/components/queue/needs-you";
import { QueueGovtCard, QueueJobCard } from "@/components/queue/queue-card";
import { ButtonLink } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getConfig, getGovtJobs, getJobs, today } from "@/lib/dashboard/data";
import { activeAtCompany, applyQueue } from "@/lib/dashboard/logic";
import { sortGovt } from "@/lib/govt/logic";
import { formatCount, plural } from "@/lib/ui/format";

const CODE = "font-mono text-small wrap-break-word";

export default async function Queue({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const [jobs, govtRows] = await Promise.all([getJobs(), getGovtJobs()]);
  const cfg = getConfig();
  const now = today();
  const queue = applyQueue(jobs, now);
  const govtQueue = sortGovt(govtRows.filter((r) => r.status === "ready_to_apply" || r.status === "needs_me" || r.status === "applying"), "deadline", now);
  const inProgress = jobs.filter((r) => r.status === "applying");
  const thresholds = { apply: cfg.scoring.apply_threshold, shortlist: cfg.scoring.shortlist_threshold };

  return (
    <div className="space-y-6">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader
        title="Apply queue"
        meta={
          <span className="text-body text-fg-muted tabular-nums">
            {plural(queue.length, "job")} · {formatCount(govtQueue.length)} government
          </span>
        }
        description={
          <>
            Jobs that are ready to apply, best first; deadlines within 3 days come before the rest. Claude in Chrome works through this list with <code className={CODE}>prompts/claude-chrome-apply.md</code>, and asks you before every submit.
          </>
        }
      />

      <NeedsYou jobs={jobs.filter((r) => r.status === "needs_me")} />
      {inProgress.length > 0 && (
        <p className="text-body text-fg-muted">
          In progress:{" "}
          {inProgress.map((r, i) => (
            <Fragment key={r.id}>
              {i > 0 && "; "}
              <Link className="text-accent-text underline-offset-2 hover:underline" href={`/jobs/${r.id}`}>
                {r.title} at {r.company}
              </Link>
              {r.last_updated && (
                <>
                  {" "}
                  (updated <DateText value={r.last_updated} />)
                </>
              )}
            </Fragment>
          ))}
        </p>
      )}

      <section aria-label="Jobs to apply to">
        {queue.length ? (
          <ol className="space-y-3">
            {queue.map((r, i) => (
              <QueueJobCard key={r.id} job={r} position={i + 1} activeCount={activeAtCompany(jobs, r.company)} maxActive={cfg.apply.max_active_per_company} thresholds={thresholds} targetLpa={cfg.preferences.min_ctc_lpa} today={now} />
            ))}
          </ol>
        ) : (
          <Card>
            <EmptyState icon={Send} title="Nothing to apply to yet" action={<ButtonLink href="/jobs?status=shortlisted">See shortlisted jobs</ButtonLink>}>
              Approve materials on a shortlisted job to add it here.
            </EmptyState>
          </Card>
        )}
      </section>

      <section aria-labelledby="govt-queue" className="space-y-3">
        <div>
          <h2 id="govt-queue" className="text-title">
            Government applications
          </h2>
          <p className="mt-1 text-body text-fg-muted">
            Soonest deadline first. Claude in Chrome uses <code className={CODE}>prompts/claude-chrome-govt-apply.md</code>: you log in, enter OTPs, solve CAPTCHAs and pay the fee; it fills the form from the application kit and asks before submitting.
          </p>
        </div>
        {govtQueue.length ? (
          <ol className="space-y-3">
            {govtQueue.map((r, i) => (
              <QueueGovtCard key={r.id} notice={r} position={i + 1} today={now} />
            ))}
          </ol>
        ) : (
          <Card>
            <EmptyState icon={Landmark} title="No government applications queued" action={<ButtonLink href="/govt">See government jobs</ButtonLink>}>
              Move an eligible notice to Ready to apply to add it here.
            </EmptyState>
          </Card>
        )}
      </section>
    </div>
  );
}
