// Turns rows into the preformatted data the charts draw: formatters can't cross into client components.
import { ChartFrame } from "@/components/charts/chart-frame";
import { ColumnChart, HBarChart, HistogramChart } from "@/components/charts/charts";
import { calibration, finalOf, type Stats } from "@/lib/dashboard/logic";
import type { Row } from "@/lib/schema";
import type { Thresholds } from "@/lib/ui/bands";
import { calibrationBars, foldTail, funnelWithConversion, histogram, perDay, sourceBars } from "@/lib/ui/charts";
import { formatCount, formatDate, formatPercent, plural } from "@/lib/ui/format";
import { sourceLabel } from "@/lib/ui/labels";

export function FunnelChart({ stats }: { stats: Stats }) {
  const stages = funnelWithConversion(stats.funnel).map((s) => ({ ...s, label: s.label === "Shortlisted+" ? "Shortlisted" : s.label }));
  return (
    <ChartFrame
      title="Funnel"
      summary={stages.map((s) => `${formatCount(s.value)} ${s.label.toLowerCase()}`).join(", ")}
      empty={stats.total ? undefined : "No jobs yet. The daily run adds jobs from your company boards and Adzuna."}
      table={{ columns: ["Stage", "Jobs", "From the stage before"], rows: stages.map((s) => [s.label, formatCount(s.value), s.conversion === null ? "—" : `${s.conversion}%`]) }}
      note="Percentages compare each stage with the one before it."
    >
      <HBarChart
        data={stages.map((s) => ({
          label: s.label,
          value: s.value,
          display: s.conversion === null ? formatCount(s.value) : `${formatCount(s.value)} · ${s.conversion}%`,
          tip: [s.label, plural(s.value, "job"), ...(s.conversion === null ? [] : [`${s.conversion}% of the stage before`])],
        }))}
        labelWidth={80}
        endWidth={84}
      />
    </ChartFrame>
  );
}

export function FoundPerDayChart({ jobs, today, timezone }: { jobs: Row[]; today: string; timezone: string }) {
  const days = perDay(jobs, today, 30).map((d) => ({ ...d, label: formatDate(d.date, timezone) }));
  const total = days.reduce((sum, d) => sum + d.value, 0);
  return (
    <ChartFrame
      title="Jobs found per day"
      summary={`${plural(total, "job")} in the last 30 days, ${formatCount(days[days.length - 1].value)} today`}
      empty={total ? undefined : "No jobs found in the last 30 days."}
      table={{ columns: ["Day", "Jobs found"], rows: days.filter((d) => d.value).reverse().map((d) => [d.label, formatCount(d.value)]) }}
    >
      <ColumnChart data={days.map((d) => ({ label: d.label, value: d.value, tip: [d.date === today ? `${d.label} (today)` : d.label, plural(d.value, "job")] }))} />
    </ChartFrame>
  );
}

export function ScoreChart({ jobs, thresholds }: { jobs: Row[]; thresholds: Thresholds }) {
  const bins = histogram(jobs.map(finalOf));
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  return (
    <ChartFrame
      title="Score distribution"
      summary={`${plural(total, "scored job")}. Shortlist from ${thresholds.shortlist}, apply from ${thresholds.apply}`}
      empty={total ? undefined : "No scored jobs yet."}
      table={{ columns: ["Score", "Jobs"], rows: bins.map((b) => [b.label, formatCount(b.count)]) }}
    >
      <HistogramChart
        data={bins.map((b) => ({ mid: b.mid, count: b.count, tip: [`Score ${b.label}`, plural(b.count, "job"), `${formatPercent(b.count, total)} of scored jobs`] }))}
        references={[
          { value: thresholds.shortlist, label: `Shortlist ${thresholds.shortlist}` },
          { value: thresholds.apply, label: `Apply ${thresholds.apply}` },
        ]}
      />
    </ChartFrame>
  );
}

export function CalibrationChart({ jobs }: { jobs: Row[] }) {
  const bands = calibrationBars(calibration(jobs));
  const applied = bands.reduce((sum, b) => sum + b.applied, 0);
  return (
    <ChartFrame
      title="Does the score predict responses?"
      summary={`Response rate by score band, from ${plural(applied, "application")}`}
      empty={applied ? undefined : "No applications yet. Response rates appear once you've applied."}
      table={{
        columns: ["Score band", "Applied", "Responses", "Rate"],
        rows: bands.map((b) => [b.label, formatCount(b.applied), formatCount(b.responded), b.rate === null ? "—" : `${b.rate}%`]),
      }}
      note="After about 20 applications, if higher bands don't get more responses, adjust the weights in config.yaml and rubric.md. Striped bars have fewer than 3 applications: too few to judge."
    >
      <HBarChart
        data={bands.map((b) => ({
          label: b.label,
          value: b.value,
          display: b.applied === 0 ? "n 0" : `${b.value}% · n ${b.applied}${b.lowN ? ", too few" : ""}`,
          tip: [`Score ${b.label}`, b.applied ? `${b.value}% answered (${b.responded} of ${b.applied})` : "No applications", ...(b.lowN && b.applied ? ["Too few to judge"] : [])],
          hatched: b.lowN,
        }))}
        max={100}
        labelWidth={48}
        endWidth={132}
      />
    </ChartFrame>
  );
}

export function SourcesChart({ stats }: { stats: Stats }) {
  const all = sourceBars(stats.bySource, sourceLabel);
  return (
    <ChartFrame
      title="Jobs found per source"
      summary={all.length ? `${plural(all.length, "source")}, most from ${all[0].label}` : "No sources yet"}
      empty={all.length ? undefined : "No jobs yet."}
      table={{ columns: ["Source", "Jobs", "Share"], rows: all.map((s) => [s.label, formatCount(s.value), formatPercent(s.value, stats.total)]) }}
    >
      <HBarChart
        data={foldTail(all).map((s) => ({ label: s.label, value: s.value, display: formatCount(s.value), tip: [s.label, plural(s.value, "job"), `${formatPercent(s.value, stats.total)} of all jobs`] }))}
        labelWidth={116}
        endWidth={52}
      />
    </ChartFrame>
  );
}
