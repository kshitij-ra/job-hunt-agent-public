import { Briefcase, Download, FileText, MoreHorizontal, SearchX } from "lucide-react";
import { cookies } from "next/headers";
import { bulkAction } from "@/app/actions";
import { BulkExclude } from "@/components/bulk-exclude";
import { DensityForm, DensityToggle } from "@/components/jobs/density-toggle";
import { JobCard, type JobListContext } from "@/components/jobs/job-card";
import { JobsTable, type Density } from "@/components/jobs/jobs-table";
import { Button, ButtonLink, buttonVariants } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { Menu } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectAll, SelectionBar, SelectionProvider } from "@/components/ui/selection";
import { SubmitButton } from "@/components/ui/submit-button";
import { getConfig, getJobs, today } from "@/lib/dashboard/data";
import { filterJobs } from "@/lib/dashboard/logic";
import { MATERIALS_STATUS, REMOTE, STATUSES } from "@/lib/schema";
import {
  activeFilterChips, clearFiltersHref, countActive, excludableByCompany, limitHref, parseLimit, statusCounts, statusFilter, statusView, toQuery, withParams, type ChipSpec, type Params,
} from "@/lib/ui/filters";
import { formatDate } from "@/lib/ui/format";
import { remoteLabel, sourceLabel } from "@/lib/ui/labels";
import { statusMeta } from "@/lib/ui/status";

const PAGE = 100;
const BULK_FORM = "jobs-bulk";
const statusLabel = (s: string) => statusMeta("job", s).label;
const workModeLabel = (v: string) => remoteLabel(v) || "Not stated";

/** The status views, in pipeline order. Any other status is one "Status" choice away, and then gets a view of its own. */
const VIEWS = ["active", "shortlisted", "prep_first", "ready_to_apply", "applied", "excluded", "all"];
const viewLabel = (v: string) => (v === "active" ? "Active" : v === "all" ? "All" : statusLabel(v));

const MORE_KEYS = ["company", "source", "remote", "prep", "materials", "max", "from", "to"];

export default async function Jobs({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const [jobs, jar] = await Promise.all([getJobs(), cookies()]);
  const cfg = getConfig();
  const tz = cfg.dashboard.timezone;
  const density: Density = jar.get("density")?.value === "compact" ? "compact" : "comfortable";

  const view = statusView(sp.status);
  // Every other filter first, so each view's count is what opening it shows.
  const matching = filterJobs(jobs, { ...sp, status: undefined });
  const counts = statusCounts(matching);
  const rows = filterJobs(matching, { status: statusFilter(view), sort: sp.sort, dir: sp.dir });
  const limit = parseLimit(sp.limit, PAGE);
  const shown = rows.slice(0, limit);

  const listHref = limit > PAGE ? limitHref("/jobs", sp, limit) : withParams("/jobs", sp);
  const exportQuery = toQuery({ ...sp, status: statusFilter(view) });
  const views = VIEWS.includes(view) ? VIEWS : [...VIEWS.slice(0, -2), view, ...VIEWS.slice(-2)];

  const chipSpecs: Record<string, ChipSpec> = {
    q: { label: "Search", chip: (v) => `“${v}”` },
    min: { label: "Score", chip: (v) => `Score ≥ ${v}` },
    max: { label: "Score", chip: (v) => `Score ≤ ${v}` },
    company: { label: "Company" },
    source: { label: "Source", value: sourceLabel },
    remote: { label: "Work mode", value: workModeLabel },
    prep: { label: "Prep", chip: (v) => (v === "yes" ? "Prep needed" : "No prep needed") },
    materials: { label: "Materials", value: (v) => statusMeta("materials", v).label },
    from: { label: "Found from", value: (v) => formatDate(v, tz) },
    to: { label: "Found until", value: (v) => formatDate(v, tz) },
  };
  const chips = activeFilterChips(sp, chipSpecs, "/jobs");
  const clearHref = clearFiltersHref("/jobs", sp, Object.keys(chipSpecs));

  const companies = [...new Set(jobs.map((r) => r.company))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  // Only sources that found something, plus the one in the URL.
  const sources = [...new Set([...jobs.map((r) => r.source), sp.source ?? ""])].filter(Boolean).sort((a, b) => sourceLabel(a).localeCompare(sourceLabel(b)));

  const ctx: JobListContext = {
    thresholds: { apply: cfg.scoring.apply_threshold, shortlist: cfg.scoring.shortlist_threshold },
    targetLpa: cfg.preferences.min_ctc_lpa,
    today: today(),
    listHref,
    excludable: excludableByCompany(jobs),
  };

  return (
    <div className="space-y-5">
      {sp.msg && (
        <noscript>
          <Callout role="status">{sp.msg}</Callout>
        </noscript>
      )}
      <PageHeader
        title="Jobs"
        count={{ shown: rows.length, total: jobs.length }}
        actions={
          // A plain link: Next would prefetch a <Link>, and run the export for nothing.
          <a className={buttonVariants({ variant: "secondary" })} href={`/api/export${exportQuery ? `?${exportQuery}` : ""}`} download>
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />
            Export CSV
          </a>
        }
      />

      {/* Keyed by the filters: an uncontrolled <select> keeps its old choice when a chip or a view link changes the URL. */}
      <FilterBar
        key={toQuery(sp)}
        action="/jobs"
        views={<SegmentedControl label="Status views" items={views.map((v) => ({ label: viewLabel(v), href: withParams("/jobs", sp, { status: v }), count: counts[v] ?? 0, active: v === view }))} />}
        search={{ defaultValue: sp.q, label: "Search title, company, location, skills and notes" }}
        primary={
          <Field label="Min score" className="w-20">
            <Input name="min" inputMode="numeric" defaultValue={sp.min} />
          </Field>
        }
        more={
          <>
            <Field label="Status">
              <Select name="status" defaultValue={view}>
                <option value="active">Active (not excluded or rejected)</option>
                <option value="all">All</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Company">
              <Select name="company" defaultValue={sp.company ?? ""}>
                <option value="">Any company</option>
                {companies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Source">
              <Select name="source" defaultValue={sp.source ?? ""}>
                <option value="">Any source</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {sourceLabel(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Work mode">
              <Select name="remote" defaultValue={sp.remote ?? ""}>
                <option value="">Any work mode</option>
                {REMOTE.map((s) => (
                  <option key={s} value={s}>
                    {workModeLabel(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Prep">
              <Select name="prep" defaultValue={sp.prep ?? ""}>
                <option value="">Any</option>
                <option value="yes">Prep needed</option>
                <option value="no">No prep needed</option>
              </Select>
            </Field>
            <Field label="Materials">
              <Select name="materials" defaultValue={sp.materials ?? ""}>
                <option value="">Any</option>
                {MATERIALS_STATUS.map((s) => (
                  <option key={s} value={s}>
                    {statusMeta("materials", s).label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Max score">
              <Input name="max" inputMode="numeric" defaultValue={sp.max} />
            </Field>
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-caption text-fg-muted">Found between</legend>
              <div className="flex gap-2">
                <Field label="From" className="min-w-0 flex-1">
                  <Input type="date" name="from" defaultValue={sp.from} />
                </Field>
                <Field label="To" className="min-w-0 flex-1">
                  <Input type="date" name="to" defaultValue={sp.to} />
                </Field>
              </div>
            </fieldset>
            <Field label="Sort by">
              <Select name="sort" defaultValue={sp.sort || "score"}>
                <option value="score">Score</option>
                <option value="date">Date found</option>
                <option value="posted">Date posted</option>
                <option value="title">Title</option>
                <option value="company">Company</option>
                <option value="ats">ATS score</option>
              </Select>
            </Field>
            <Field label="Order">
              <Select name="dir" defaultValue={sp.dir === "asc" ? "asc" : "desc"}>
                <option value="desc">Highest or newest first</option>
                <option value="asc">Lowest, oldest or A to Z first</option>
              </Select>
            </Field>
          </>
        }
        moreCount={countActive(sp, MORE_KEYS)}
        actions={<DensityToggle density={density} />}
        chips={chips}
        clearHref={clearHref}
      />
      <DensityForm density={density} back={listHref} />

      {!shown.length ? (
        <Card>
          {!jobs.length ? (
            <EmptyState icon={Briefcase} title="No jobs yet">
              The daily run adds jobs from your company boards and job sites. Run <code className="font-mono text-small">npm run daily</code> to start now.
            </EmptyState>
          ) : chips.length ? (
            <EmptyState icon={SearchX} title="No jobs match these filters" action={<ButtonLink href={clearHref}>Clear filters</ButtonLink>} />
          ) : (
            <EmptyState icon={Briefcase} title="No jobs in this view" action={view !== "all" && <ButtonLink href="/jobs?status=all">See all jobs</ButtonLink>} />
          )}
        </Card>
      ) : (
        <form id={BULK_FORM} action={bulkAction}>
          <input type="hidden" name="back" value={listHref} />
          <SelectionProvider>
            {/* Both renderings are in the HTML, so the server needn't guess the screen size. */}
            <Card inset className="max-md:hidden">
              <JobsTable rows={shown} params={sp} density={density} ctx={ctx} />
            </Card>
            <div className="md:hidden">
              <div className="mb-1 pl-4">
                <SelectAll label="Select all jobs shown" showLabel />
              </div>
              <ul className="space-y-3">
                {shown.map((r) => (
                  <JobCard key={r.id} job={r} ctx={ctx} />
                ))}
              </ul>
            </div>
            <Pagination shown={shown.length} total={rows.length} step={PAGE} moreHref={limitHref("/jobs", sp, limit + PAGE)} />
            <SelectionBar
              fallback={
                <div className="flex flex-wrap items-end gap-2 py-3">
                  <Field label="With the selected jobs">
                    <Select name="bulk" defaultValue="">
                      <option value="">Choose an action</option>
                      <option value="shortlist">Shortlist</option>
                      <option value="generate">Generate materials</option>
                      <option value="queue">Move to apply queue</option>
                      <option value="applied">Mark applied</option>
                      <option value="rescore">Re-score</option>
                      <option value="exclude">Exclude</option>
                      <option value="exclude_company">Exclude their companies</option>
                    </Select>
                  </Field>
                  <Field label="Reason (to exclude)">
                    <Input name="reason" />
                  </Field>
                  <Button type="submit">Run action</Button>
                </div>
              }
            >
              <SubmitButton name="bulk" value="shortlist" size="sm" variant="primary" pendingLabel="Shortlisting…">
                Shortlist
              </SubmitButton>
              <SubmitButton name="bulk" value="generate" size="sm" icon={<FileText />} pendingLabel="Starting…">
                Generate materials
              </SubmitButton>
              <SubmitButton name="bulk" value="queue" size="sm" pendingLabel="Moving…">
                Move to apply queue
              </SubmitButton>
              <Menu
                align="start"
                side="top"
                trigger={
                  <Button size="sm" icon={<MoreHorizontal />}>
                    More
                  </Button>
                }
                sections={[
                  {
                    items: [
                      { label: "Mark applied", form: BULK_FORM, name: "bulk", value: "applied" },
                      { label: "Re-score", form: BULK_FORM, name: "bulk", value: "rescore" },
                    ],
                  },
                ]}
              />
              <BulkExclude kind="jobs" />
            </SelectionBar>
          </SelectionProvider>
        </form>
      )}
    </div>
  );
}
