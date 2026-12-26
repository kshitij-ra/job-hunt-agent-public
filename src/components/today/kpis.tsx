import { StatTile } from "@/components/ui/stat-tile";
import type { Stats } from "@/lib/dashboard/logic";
import { weekDelta } from "@/lib/ui/charts";
import { formatCount, plural } from "@/lib/ui/format";
import type { Row } from "@/lib/schema";

/** The headline numbers, each a link to the jobs behind it. */
export function Kpis({ jobs, stats: s, today, followUps }: { jobs: Row[]; stats: Stats; today: string; followUps: number }) {
  const found = weekDelta(jobs, today, "date_found");
  const applied = weekDelta(jobs, today, "applied_date");
  const prep = s.byStatus.prep_first ?? 0;
  const versus = found.change === 0 ? "Same as the week before" : `${formatCount(Math.abs(found.change))} ${found.change > 0 ? "more" : "fewer"} than the week before`;
  const shortlisted = [s.avgScoreShortlisted === null ? "" : `Average score ${s.avgScoreShortlisted}`, prep ? `${formatCount(prep)} to prep first` : ""].filter(Boolean).join(" · ");
  return (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <StatTile
        label="New this week"
        value={found.current}
        href="/jobs?sort=date"
        context={
          <>
            <span className="block">{versus}</span>
            <span className="block">
              {formatCount(s.foundToday)} today · {formatCount(s.total)} in total
            </span>
          </>
        }
      />
      <StatTile label="Shortlisted" value={s.byStatus.shortlisted ?? 0} href="/jobs?status=shortlisted&sort=score" context={shortlisted || undefined} />
      <StatTile label="Ready to apply" value={s.byStatus.ready_to_apply ?? 0} href="/jobs?status=ready_to_apply&sort=score" context="Materials approved" />
      <StatTile label="Applied" value={s.applied} href="/jobs?status=applied" delta={applied.current ? { value: applied.current, period: "7d", better: "up" } : undefined} context={applied.current ? undefined : "None this week"} />
      <StatTile
        label="Response rate"
        value={s.responseRate === null ? "—" : `${s.responseRate}%`}
        href="/jobs?status=applied"
        context={
          s.responseRate === null ? (
            "After your first applications"
          ) : (
            <>
              <span className="block">of {plural(s.applied, "application")}</span>
              {followUps > 0 && <span className="block">{plural(followUps, "follow-up")} due</span>}
            </>
          )
        }
      />
      <StatTile label="Interviews" value={s.byStatus.interview ?? 0} href="/jobs?status=interview" context={plural(s.byStatus.offer ?? 0, "offer")} />
    </section>
  );
}
