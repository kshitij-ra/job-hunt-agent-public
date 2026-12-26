import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CtcLine } from "@/components/ctc";
import { JobActivity } from "@/components/job/activity";
import { JobDescription } from "@/components/job/description";
import { JobMaterials, type ResumeSources } from "@/components/job/materials";
import { JobMenu } from "@/components/job/job-menu";
import { JobNextStep } from "@/components/job/next-step";
import { JobOverview } from "@/components/job/overview";
import { StatusMenu } from "@/components/status-menu";
import { EligibilityBadge, LivenessBadge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/callout";
import { ExtLink } from "@/components/ui/ext-link";
import { PageHeader } from "@/components/ui/page-header";
import { ScoreBadge } from "@/components/ui/score-badge";
import { TabNav } from "@/components/ui/tab-nav";
import { ctcView } from "@/lib/ctc";
import { getConfig, getHistory, getJd, getJob, getJobs, today } from "@/lib/dashboard/data";
import { activeAtCompany, finalOf, num, postingAgeDays } from "@/lib/dashboard/logic";
import { jobFolder } from "@/lib/drive";
import { env } from "@/lib/env";
import { parseExperienceBank } from "@/lib/experience";
import { loadResumeRecord } from "@/lib/materials/index";
import type { ResumeRecord } from "@/lib/materials/model";
import { loadProfile } from "@/lib/profile";
import type { Row } from "@/lib/schema";
import { plural } from "@/lib/ui/format";
import { jobHref, jobTab, safeBack } from "@/lib/ui/job-page";
import { remoteLabel } from "@/lib/ui/labels";
import { nextStep } from "@/lib/ui/next-step";

/** Older than this, a posting is often stale or a repost. */
const STALE_DAYS = 45;
/** Statuses that excluding a company leaves alone (as in `bulkAction`). */
const KEPT = ["applied", "interview", "offer", "rejected", "excluded"];

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // The page itself reports a Sheet failure; the title just falls back to the app's.
  const row = await getJob((await params).id).catch(() => undefined);
  return row ? { title: `${row.title} · ${row.company}` } : {};
}

async function loadRecord(row: Row): Promise<{ record: ResumeRecord | null; error?: string }> {
  if (!row.materials_status || row.materials_status === "none") return { record: null };
  if (!env("GOOGLE_OAUTH_REFRESH_TOKEN")) return { record: null, error: "Resume editing needs Google Drive. Add the GOOGLE_OAUTH_* settings (docs/setup-google.md)." };
  try {
    return { record: await loadResumeRecord(await jobFolder({ id: row.id, company: row.company, title: row.title })) };
  } catch (e) {
    console.error(e);
    return { record: null, error: `Couldn't read the resume from Google Drive: ${(e instanceof Error && e.message) || "it gave no reason"}` };
  }
}

/** Names for the employer and project ids in a resume record, and the master resume to compare it with. */
function resumeSources(): ResumeSources {
  const profile = loadProfile();
  const names = new Map(parseExperienceBank(profile.experienceBank).map((e) => [e.id, e.title]));
  for (const e of profile.facts.employment) names.set(e.id, e.employer);
  return { names, master: profile.resume };
}

export default async function JobDetail({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const msg = one(sp.msg);
  const field = one(sp.field);
  const tab = jobTab(one(sp.tab));
  const listBack = safeBack(one(sp.back));
  const row = await getJob(id);
  if (!row) notFound();

  const jobs = await getJobs();
  const cfg = getConfig();
  const day = today();
  const here = jobHref(id, tab, listBack);
  const target = cfg.preferences.min_ctc_lpa;
  const ctc = ctcView(row, target);
  const age = postingAgeDays(row, day);
  const active = activeAtCompany(jobs, row.company);
  const affected = jobs.filter((r) => r.company === row.company && !KEPT.includes(r.status)).length;
  const sheetId = env("GOOGLE_SHEET_ID");
  const step = nextStep(row, {
    today: day,
    now: new Date(),
    tz: cfg.dashboard.timezone,
    followUpDays: cfg.follow_up.days,
    maxFollowUps: cfg.follow_up.max_follow_ups,
    shortlistThreshold: cfg.scoring.shortlist_threshold,
  });

  return (
    <div className="space-y-5">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader
        back={{ href: listBack ?? "/jobs", label: "Jobs" }}
        title={row.title || "Untitled job"}
        description={[row.company, row.location, remoteLabel(row.remote), row.salary].filter(Boolean).join(" · ")}
        meta={
          <>
            <ScoreBadge score={finalOf(row)} override={row.my_score ? { ai: num(row.ai_score) } : undefined} thresholds={{ apply: cfg.scoring.apply_threshold, shortlist: cfg.scoring.shortlist_threshold }} />
            {row.eligibility && <EligibilityBadge value={row.eligibility} />}
            <LivenessBadge value={row.liveness} />
            <CtcLine ctc={ctc} target={target} detail />
            <span className="inline-flex flex-wrap gap-x-4 gap-y-1 text-body">
              <ExtLink href={row.url}>Posting</ExtLink>
              <ExtLink href={row.apply_url}>Apply page</ExtLink>
            </span>
          </>
        }
        actions={
          <>
            <StatusMenu id={id} status={row.status} back={here} className="max-md:flex-1" />
            <JobMenu id={id} company={row.company} affected={affected} sheetUrl={sheetId ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit` : undefined} back={here} />
          </>
        }
      />

      {/* A closed posting is already said by its badge and, before you apply, by the next step. */}
      {age !== null && age > STALE_DAYS && row.liveness !== "closed" && <Callout tone="warning">Posted {plural(age, "day")} ago. It may be stale, or a repost.</Callout>}
      {active >= cfg.apply.max_active_per_company && (
        <Callout tone="warning">
          You already have {plural(active, "active application")} at {row.company}.
        </Callout>
      )}

      <JobNextStep row={row} step={step} here={here} listBack={listBack} />

      <TabNav
        label="Job sections"
        items={[
          { label: "Overview", href: jobHref(id, "overview", listBack), active: tab === "overview" },
          { label: row.materials_status === "ready" ? "Materials (to review)" : "Materials", href: jobHref(id, "materials", listBack), active: tab === "materials" },
          { label: "Job description", href: jobHref(id, "description", listBack), active: tab === "description" },
          { label: "Activity", href: jobHref(id, "activity", listBack), active: tab === "activity" },
        ]}
      />

      {tab === "overview" && <JobOverview row={row} cfg={cfg} back={here} scoreError={field === "my_score" ? msg : undefined} />}
      {tab === "materials" && <MaterialsTab row={row} back={here} />}
      {tab === "description" && <JobDescription row={row} jd={await getJd(id)} />}
      {tab === "activity" && <JobActivity row={row} history={(await getHistory()).filter((h) => h.job_id === id)} back={here} />}
    </div>
  );
}

/** Drive is slow, so the resume record is read only when its tab is open. */
async function MaterialsTab({ row, back }: { row: Row; back: string }) {
  const { record, error } = await loadRecord(row);
  return <JobMaterials row={row} back={back} record={record} error={error} sources={record && resumeSources()} />;
}
