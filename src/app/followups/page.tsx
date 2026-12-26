import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { markFollowedUp, setStatus } from "@/app/actions";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { getConfig, getJobs, today } from "@/lib/dashboard/data";
import { followUpsDue } from "@/lib/dashboard/logic";
import { loadProfile } from "@/lib/profile";
import { cn } from "@/lib/ui/cn";
import { followUpDate, followUpNote, waitingFollowUps } from "@/lib/ui/followup-note";
import { formatDate, plural } from "@/lib/ui/format";

/** Your name for the note. A profile that can't be read shouldn't take the page down with it. */
function myName(): string {
  try {
    return loadProfile().facts.name;
  } catch {
    return "";
  }
}

export default async function FollowUps({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const jobs = await getJobs();
  const cfg = getConfig();
  const { days, max_follow_ups: max } = cfg.follow_up;
  const tz = cfg.dashboard.timezone;
  const now = today();
  const due = followUpsDue(jobs, now, days, max);
  const waiting = waitingFollowUps(jobs, due, days, max);
  const waitingText = waiting.count
    ? `${plural(waiting.count, due.length ? "other application" : "application")} ${waiting.count === 1 ? "is" : "are"} waiting${waiting.next ? `; the next is due on ${formatDate(waiting.next, tz)}` : " to hear back"}.`
    : "";
  const name = due.length ? myName() : "";

  return (
    <div className="space-y-5">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader
        title="Follow-ups"
        description={`Applications with no reply after ${plural(days, "day")}. Up to ${plural(max, "follow-up")} each. A short note about the role is enough: copy the one here and add a line of your own before you send it.`}
      />
      {due.length ? (
        <ul className="space-y-3">
          {due.map((r) => {
            const by = followUpDate(r, days);
            const sent = Number(r.follow_up_count || 0);
            return (
              <Card as="li" key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="min-w-0 flex-1 basis-64">
                  <h2>
                    <Link className="text-heading text-accent-text underline-offset-2 wrap-break-word hover:underline" href={`/jobs/${r.id}`}>
                      {r.title}
                    </Link>
                  </h2>
                  <p className="text-body text-fg-muted">{r.company}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-small text-fg-muted">
                    {r.applied_date && (
                      <span>
                        Applied <DateText value={r.applied_date} />
                      </span>
                    )}
                    <span className={cn("font-medium", by < now ? "text-danger-text" : "text-warning-text")}>{by < now ? `Follow up by ${formatDate(by, tz)}` : "Follow up today"}</span>
                    <span>
                      {sent} of {plural(max, "follow-up")} sent
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={markFollowedUp}>
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton variant="primary">Mark followed up</SubmitButton>
                  </form>
                  <CopyButton text={followUpNote({ company: r.company, title: r.title, appliedOn: r.applied_date ? formatDate(r.applied_date, tz) : "", name })}>Copy note</CopyButton>
                  {(["interview", "rejected"] as const).map((s) => (
                    <form key={s} action={setStatus}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="status" value={s} />
                      <input type="hidden" name="back" value="/followups" />
                      <SubmitButton variant="ghost">{s === "interview" ? "Got an interview" : "Rejected"}</SubmitButton>
                    </form>
                  ))}
                </div>
              </Card>
            );
          })}
        </ul>
      ) : (
        <Card>
          <EmptyState icon={CheckCircle2} title="No follow-ups due">
            {waitingText || `Applications show up here ${plural(days, "day")} after you apply.`}
          </EmptyState>
        </Card>
      )}
      {due.length > 0 && waitingText && <p className="text-body text-fg-muted">{waitingText}</p>}
    </div>
  );
}
