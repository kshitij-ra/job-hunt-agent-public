import Link from "next/link";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { ScoreBadge } from "@/components/ui/score-badge";
import { finalOf, num } from "@/lib/dashboard/logic";
import type { Row } from "@/lib/schema";
import type { Thresholds } from "@/lib/ui/bands";

export function TopMatches({ jobs, thresholds }: { jobs: Row[]; thresholds: Thresholds }) {
  const top = jobs
    .filter((r) => ["shortlisted", "prep_first", "ready_to_apply"].includes(r.status))
    .sort((a, b) => (finalOf(b) ?? 0) - (finalOf(a) ?? 0))
    .slice(0, 5);
  return (
    <Card as="section" inset className="min-w-0">
      <CardHeader
        title="Top matches"
        actions={
          <Link className="rounded-sm text-small text-accent-text underline-offset-2 hover:underline" href="/jobs?status=active&sort=score">
            All jobs →
          </Link>
        }
      />
      {top.length ? (
        <ul>
          {top.map((r) => (
            <li key={r.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1 border-t border-border px-4 py-2.5 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] md:px-5">
              <span className="mt-0.5">
                <ScoreBadge score={finalOf(r)} override={num(r.my_score) === null ? undefined : { ai: num(r.ai_score) }} thresholds={thresholds} />
              </span>
              <div className="min-w-0">
                <Link className="line-clamp-2 text-body font-medium wrap-break-word underline-offset-2 hover:underline" href={`/jobs/${r.id}`}>
                  {r.title}
                </Link>
                <div className="truncate text-small text-fg-muted" title={[r.company, r.location].filter(Boolean).join(" · ")}>
                  {[r.company, r.location].filter(Boolean).join(" · ")}
                </div>
              </div>
              <div className="col-start-2 sm:col-start-3 sm:row-start-1">
                <StatusBadge status={r.status} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pt-2 pb-8 text-center text-body text-fg-muted md:px-5">No shortlisted jobs yet. Jobs scoring {thresholds.shortlist}+ appear here after the daily run.</p>
      )}
    </Card>
  );
}
