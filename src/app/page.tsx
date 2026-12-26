import { AttentionList } from "@/components/today/attention-list";
import { GovtSummary } from "@/components/today/govt-summary";
import { Kpis } from "@/components/today/kpis";
import { RecentRuns } from "@/components/today/recent-runs";
import { RunStatus } from "@/components/today/run-status";
import { CalibrationChart, FoundPerDayChart, FunnelChart, ScoreChart, SourcesChart } from "@/components/today/today-charts";
import { TopMatches } from "@/components/today/top-matches";
import { Callout } from "@/components/ui/callout";
import { PageHeader } from "@/components/ui/page-header";
import { getConfig, getGovtJobs, getJobs, getRuns, today } from "@/lib/dashboard/data";
import { computeStats, followUpsDue } from "@/lib/dashboard/logic";
import { attentionItems, latestRun } from "@/lib/ui/attention";
import { formatDate, todayIso } from "@/lib/ui/format";

export default async function Today({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const [jobs, runs, govt] = await Promise.all([getJobs(), getRuns(), getGovtJobs()]);
  const cfg = getConfig();
  const now = new Date();
  const day = today();
  const tz = cfg.dashboard.timezone;
  const thresholds = { apply: cfg.scoring.apply_threshold, shortlist: cfg.scoring.shortlist_threshold };
  const stats = computeStats(jobs, day, cfg.follow_up.days);
  const items = attentionItems(jobs, govt, runs, {
    today: day,
    now,
    followUpDays: cfg.follow_up.days,
    maxFollowUps: cfg.follow_up.max_follow_ups,
    maxActivePerCompany: cfg.apply.max_active_per_company,
  });
  const followUps = followUpsDue(jobs, day, cfg.follow_up.days, cfg.follow_up.max_follow_ups).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Today" description={formatDate(todayIso(now, tz), tz, "long")} actions={<RunStatus run={latestRun(runs)} />} />
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <AttentionList items={items} />
      <Kpis jobs={jobs} stats={stats} today={day} followUps={followUps} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <TopMatches jobs={jobs} thresholds={thresholds} />
        <FunnelChart stats={stats} />
        <FoundPerDayChart jobs={jobs} today={day} timezone={tz} />
        <ScoreChart jobs={jobs} thresholds={thresholds} />
        <CalibrationChart jobs={jobs} />
        <SourcesChart stats={stats} />
      </div>
      {(cfg.govt.enabled || govt.length > 0) && <GovtSummary rows={govt} today={day} />}
      <RecentRuns runs={runs} />
    </div>
  );
}
