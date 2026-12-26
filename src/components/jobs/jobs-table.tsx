import { CtcLine } from "@/components/ctc";
import { MaterialsBadge, StatusBadge } from "@/components/ui/badge";
import { DateText } from "@/components/ui/date-text";
import { SelectAll } from "@/components/ui/selection";
import { SortHeader } from "@/components/ui/sort-header";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { ctcView } from "@/lib/ctc";
import type { Row } from "@/lib/schema";
import type { Params } from "@/lib/ui/filters";
import { sourceLabel } from "@/lib/ui/labels";
import { EligibilityFlag, hasMaterials, JobCheckbox, JobGaps, JobLink, jobMeta, JobScore, StalePosting, type JobListContext } from "./job-card";

export type Density = "comfortable" | "compact";

/**
 * The Jobs table, from `md` up. Columns that don't fit a narrow window leave the
 * table (`display: none`, header and cells together) and show under the title
 * instead, so nothing is lost and the page never scrolls sideways.
 */
export function JobsTable({ rows, params, density, ctx }: { rows: Row[]; params: Params; density: Density; ctx: JobListContext }) {
  const sort = { basePath: "/jobs", params, defaultSort: "score" };
  return (
    <Table
      caption="Jobs"
      density={density}
      stickyHeader
      // Columns: 1 select, 2 score, 3 job, 4 status, 5 gaps, 6 found, 7 posted, 8 materials.
      className="max-xl:[&_:is(th,td):is(:nth-child(5),:nth-child(6))]:hidden max-lg:[&_:is(th,td):nth-child(n+7)]:hidden"
    >
      <THead>
        <tr>
          <Th className="w-10">
            <span className="-my-2 -ml-3 block size-10">
              <SelectAll label="Select all jobs shown" />
            </span>
          </Th>
          <SortHeader {...sort} label="Score" sortKey="score" numeric />
          <SortHeader {...sort} label="Job" sortKey="title" firstDir="asc" />
          <Th>Status</Th>
          <Th>Gaps</Th>
          <SortHeader {...sort} label="Found" sortKey="date" />
          <SortHeader {...sort} label="Posted" sortKey="posted" />
          <SortHeader {...sort} label="Materials" sortKey="ats" />
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => {
          const meta = jobMeta(r);
          return (
            <Tr key={r.id}>
              <Td>
                <span className="-my-2.5 -ml-3 block size-10 group-data-[density=compact]/table:-my-2">
                  <JobCheckbox job={r} excludable={ctx.excludable} />
                </span>
              </Td>
              <Td numeric>
                <JobScore job={r} thresholds={ctx.thresholds} />
              </Td>
              {/* max-w-0 with w-full: the column takes the space that's left, and long lines truncate instead of widening it. */}
              <Td className="w-full max-w-0 min-w-56">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <JobLink job={r} listHref={ctx.listHref} />
                  <EligibilityFlag job={r} />
                </div>
                <p className="truncate text-small text-fg-muted" title={meta}>
                  {meta}
                </p>
                <CtcLine ctc={ctcView(r, ctx.targetLpa)} target={ctx.targetLpa} />
                {density === "comfortable" && r.why_apply && (
                  <p className="truncate text-small text-fg-muted" title={r.why_apply}>
                    {r.why_apply}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-fg-subtle xl:hidden">
                  <JobGaps job={r} />
                  <span>
                    {r.source === "manual" ? "Added by you" : `Found on ${sourceLabel(r.source) || "an unknown source"}`} <DateText value={r.date_found} />
                  </span>
                  {r.posted_date && (
                    <span className="lg:hidden">
                      Posted <DateText value={r.posted_date} /> <StalePosting job={r} today={ctx.today} />
                    </span>
                  )}
                  {(hasMaterials(r) || r.resume_ats_score) && (
                    <span className="flex flex-wrap items-center gap-1.5 lg:hidden">
                      {hasMaterials(r) && <MaterialsBadge status={r.materials_status} />}
                      {r.resume_ats_score && <>ATS {r.resume_ats_score}</>}
                    </span>
                  )}
                </div>
              </Td>
              <Td>
                <StatusBadge status={r.status} />
                {r.prep_needed === "yes" && <p className="mt-1 text-small text-warning-text">Prep needed</p>}
              </Td>
              <Td>{r.missing_skills ? <JobGaps job={r} /> : <span className="text-small text-fg-subtle">None listed</span>}</Td>
              <Td className="text-small text-fg-muted">
                <DateText value={r.date_found} className="whitespace-nowrap" />
                <p className="text-fg-subtle">{sourceLabel(r.source)}</p>
              </Td>
              <Td className="text-small whitespace-nowrap text-fg-muted">
                {r.posted_date ? <DateText value={r.posted_date} /> : <span className="text-fg-subtle">Not stated</span>}
                <div>
                  <StalePosting job={r} today={ctx.today} />
                </div>
              </Td>
              <Td className="text-small">
                {hasMaterials(r) ? <MaterialsBadge status={r.materials_status} /> : <span className="text-fg-subtle">None</span>}
                {r.resume_ats_score && <p className="mt-0.5 text-fg-subtle tabular-nums">ATS {r.resume_ats_score}</p>}
              </Td>
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
