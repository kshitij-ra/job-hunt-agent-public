import Link from "next/link";
import { CtcLine } from "@/components/ctc";
import { Badge, MaterialsBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { Checkbox } from "@/components/ui/field";
import { StatusIcon } from "@/components/ui/icon";
import { ScoreBadge } from "@/components/ui/score-badge";
import { ctcView } from "@/lib/ctc";
import { finalOf, num, postingAgeDays } from "@/lib/dashboard/logic";
import type { Row } from "@/lib/schema";
import { parseMissingSkills } from "@/lib/scoring";
import type { Thresholds } from "@/lib/ui/bands";
import { plural } from "@/lib/ui/format";
import { remoteLabel, sourceLabel } from "@/lib/ui/labels";
import { statusMeta } from "@/lib/ui/status";

/** What every row needs besides the job itself. The table and the cards show the same jobs, so they share it. */
export interface JobListContext {
  thresholds: Thresholds;
  /** preferences.min_ctc_lpa */
  targetLpa: number | null;
  today: string;
  /** This list's URL: the job page links back to it. */
  listHref: string;
  /** Company -> how many of its jobs "Exclude their companies" would mark. */
  excludable: Map<string, number>;
}

/** A posting older than this may be stale, so its age is called out. */
const STALE_DAYS = 45;

export const jobMeta = (r: Row) => [r.company, r.location, remoteLabel(r.remote)].filter(Boolean).join(" · ");
export const hasMaterials = (r: Row) => !!r.materials_status && r.materials_status !== "none";

export function JobLink({ job, listHref }: { job: Row; listHref: string }) {
  return (
    <Link className="font-medium text-accent-text underline-offset-2 wrap-break-word hover:underline" href={`/jobs/${job.id}?back=${encodeURIComponent(listHref)}`}>
      {job.title}
    </Link>
  );
}

export function JobScore({ job, thresholds }: { job: Row; thresholds: Thresholds }) {
  return <ScoreBadge score={finalOf(job)} override={job.my_score ? { ai: num(job.ai_score) } : undefined} thresholds={thresholds} />;
}

export function JobCheckbox({ job, excludable }: { job: Row; excludable: Map<string, number> }) {
  return <Checkbox name="ids" value={job.id} label={`Select ${job.title} at ${job.company}`} labelHidden className="pointer-coarse:size-11" data-group={job.company} data-group-count={excludable.get(job.company) ?? 0} />;
}

export const EligibilityFlag = ({ job }: { job: Row }) => (job.eligibility === "maybe" ? <Badge tone="warning">{statusMeta("eligibility", "maybe").label}</Badge> : null);

/** "57 days old", or nothing for a posting that's recent or has no date. */
export function StalePosting({ job, today }: { job: Row; today: string }) {
  const age = postingAgeDays(job, today);
  return age !== null && age > STALE_DAYS ? <span className="text-warning-text">{plural(age, "day")} old</span> : null;
}

/** The first missing skills by name; the icon and tone say how long each takes, and the rest are in "+3". */
export function JobGaps({ job, max = 2 }: { job: Row; max?: number }) {
  const gaps = parseMissingSkills(job.missing_skills);
  if (!gaps.length) {
    // Typed by hand, without the (quick_learn) tags: show it as written.
    return job.missing_skills ? (
      <span className="line-clamp-2 text-small text-fg-muted" title={job.missing_skills}>
        {job.missing_skills}
      </span>
    ) : null;
  }
  const describe = (g: { skill: string; gap_type: string }) => `${g.skill}: ${statusMeta("gap", g.gap_type).label}`;
  const rest = gaps.slice(max);
  return (
    <span className="flex flex-wrap items-center gap-1">
      {gaps.slice(0, max).map((g) => {
        const m = statusMeta("gap", g.gap_type);
        return (
          <Badge key={g.skill} tone={m.tone} variant="outline" title={describe(g)} className="max-w-36">
            <StatusIcon name={m.icon} />
            <span className="truncate">{g.skill}</span>
            <span className="sr-only">({m.label})</span>
          </Badge>
        );
      })}
      {rest.length > 0 && (
        <span className="text-small text-fg-muted" title={rest.map(describe).join("\n")}>
          +{rest.length}
          <span className="sr-only"> more missing skills</span>
        </span>
      )}
    </span>
  );
}

/** One job below `md`, where the table doesn't fit. */
export function JobCard({ job: r, ctx }: { job: Row; ctx: JobListContext }) {
  const meta = jobMeta(r);
  return (
    <Card as="li" className="flex items-start gap-1 py-3 pr-4 pl-1 has-[input[name=ids]:checked]:bg-accent-subtle">
      <JobCheckbox job={r} excludable={ctx.excludable} />
      <div className="min-w-0 flex-1 space-y-1.5 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <JobScore job={r} thresholds={ctx.thresholds} />
          <span className="ml-auto">
            <StatusBadge status={r.status} />
          </span>
        </div>
        <div className="line-clamp-2" title={r.title}>
          <JobLink job={r} listHref={ctx.listHref} />
        </div>
        <p className="truncate text-small text-fg-muted" title={meta}>
          {meta}
        </p>
        <CtcLine ctc={ctcView(r, ctx.targetLpa)} target={ctx.targetLpa} />
        {r.why_apply && (
          <p className="line-clamp-2 text-small text-fg-muted" title={r.why_apply}>
            {r.why_apply}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
          <EligibilityFlag job={r} />
          {r.prep_needed === "yes" && <Badge tone="warning">Prep needed</Badge>}
          {hasMaterials(r) && <MaterialsBadge status={r.materials_status} />}
          {r.resume_ats_score && <span className="text-small text-fg-subtle">ATS {r.resume_ats_score}</span>}
        </div>
        <JobGaps job={r} />
        <p className="flex flex-wrap gap-x-3 text-small text-fg-subtle">
          <span>
            {r.source === "manual" ? "Added by you" : `Found on ${sourceLabel(r.source) || "an unknown source"}`} <DateText value={r.date_found} />
          </span>
          {r.posted_date && (
            <span>
              Posted <DateText value={r.posted_date} /> <StalePosting job={r} today={ctx.today} />
            </span>
          )}
        </p>
      </div>
    </Card>
  );
}
