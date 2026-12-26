import Link from "next/link";
import { setSkillStatus } from "@/app/actions";
import { Badge, GapBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { ExtLink } from "@/components/ui/ext-link";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Row } from "@/lib/schema";
import { formatCount, plural } from "@/lib/ui/format";
import { MarkLearned } from "./mark-learned";

const CHIPS = 3;

export function SkillCard({ s, jobs, onDemand, back, error }: { s: Row; /** The jobs this skill would unlock that are still in the Sheet. */ jobs: Row[]; onDemand: boolean; back: string; error?: string }) {
  const learned = s.status === "learned";
  const learning = s.status === "learning";
  const unlocks = Number(s.jobs_unlocked) || 0;
  // The save re-scores every id in the row, so the button counts those.
  const ids = s.job_ids.split(",").filter(Boolean);
  const avg = Number(s.avg_score_of_those_jobs);

  return (
    <Card as="li" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 text-heading wrap-break-word">{s.skill}</h2>
            {s.gap_type && <GapBadge type={s.gap_type} />}
            {learning && <Badge tone="info">Learning</Badge>}
            {learned && <Badge tone="success">Learned</Badge>}
          </div>
          <p className="text-body text-fg-muted">
            Unlocks <strong className="font-semibold text-fg tabular-nums">{formatCount(unlocks)}</strong> {plural(unlocks, "job").replace(/^\S+ /, "")}
            {s.avg_score_of_those_jobs && Number.isFinite(avg) && <> · average score {Math.round(avg)}</>}
          </p>
        </div>
        {!learned && (
          <div className="flex flex-wrap items-center gap-2 max-md:w-full">
            <form action={setSkillStatus}>
              <input type="hidden" name="skill" value={s.skill} />
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="status" value={learning ? "to_learn" : "learning"} />
              <SubmitButton aria-label={`${learning ? "Stop" : "Start"} learning ${s.skill}`}>
                {learning ? "Stop learning" : "Start learning"}
              </SubmitButton>
            </form>
            <MarkLearned skill={s.skill} rescores={onDemand ? ids.length : 0} back={back} error={error} />
          </div>
        )}
      </div>

      {(jobs.length > 0 || s.learning_plan_link) && (
        <div className="flex flex-wrap items-center gap-2">
          {jobs.slice(0, CHIPS).map((j) => (
            <Link
              key={j.id}
              href={`/jobs/${encodeURIComponent(j.id)}`}
              title={`${j.company} – ${j.title}`}
              className="chip press inline-flex min-h-6 max-w-full min-w-0 items-center rounded-sm bg-surface-2 px-2 text-small text-fg hover:bg-surface-3 pointer-coarse:min-h-11"
            >
              <span className="truncate">
                {j.company} – {j.title}
              </span>
            </Link>
          ))}
          {jobs.length > CHIPS && (
            <Link href={`/jobs?q=${encodeURIComponent(s.skill)}`} className="rounded-sm text-small text-accent-text underline-offset-2 hover:underline">
              +{formatCount(jobs.length - CHIPS)} more<span className="sr-only"> jobs that need {s.skill}</span>
            </Link>
          )}
          <ExtLink href={s.learning_plan_link} className="text-small">
            Learning plan
          </ExtLink>
        </div>
      )}

      {learned && (s.evidence || s.date_learned) && (
        <details>
          <summary className="w-fit cursor-pointer rounded-sm text-body text-accent-text underline-offset-2 hover:underline">What you built</summary>
          <p className="mt-2 text-body wrap-anywhere">{s.evidence || "Nothing was written down."}</p>
          {s.date_learned && (
            <p className="mt-1 text-small text-fg-muted">
              Learned <DateText value={s.date_learned} />
            </p>
          )}
        </details>
      )}
    </Card>
  );
}
