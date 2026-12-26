import { Landmark, MoreHorizontal, Send, Star } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { govtBulk } from "@/app/actions";
import { BulkExclude } from "@/components/bulk-exclude";
import { NoticeCards, NoticeTable } from "@/components/govt/notice-list";
import { Button, ButtonLink } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { Menu } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { Popover } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectAll, SelectionBar, SelectionProvider } from "@/components/ui/selection";
import { StatTile } from "@/components/ui/stat-tile";
import { SubmitButton } from "@/components/ui/submit-button";
import { getGovtJobs, today } from "@/lib/dashboard/data";
import { filterGovt, govtStats } from "@/lib/govt/logic";
import { GOVT_LEVELS, GOVT_ROLE_CATEGORIES } from "@/lib/schema";
import { activeFilterChips, clearFiltersHref, countActive, limitHref } from "@/lib/ui/filters";
import {
  excludableByOrg, GOVT_CHIPS, GOVT_FILTER_KEYS, GOVT_MORE_KEYS, GOVT_PAGE_SIZE, GOVT_SORTS, govtParams, govtViews, toGovtFilters, withStatus, type RawParams,
} from "@/lib/ui/govt-filters";
import { categoryLabel, levelLabel } from "@/lib/ui/labels";
import { statusMeta } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Government jobs" };

const FORM = "govt-bulk";
const MORE_ACTIONS = [
  { value: "applied", label: "Mark applied" },
  { value: "recheck", label: "Re-check eligibility" },
  { value: "reread", label: "Read the notice again" },
];

export default async function Govt({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = await searchParams;
  const msg = [sp.msg].flat()[0];
  const p = govtParams(sp);
  const all = withStatus(await getGovtJobs());
  const t = today();
  const matches = filterGovt(all, toGovtFilters(p), t);
  const limit = Math.max(GOVT_PAGE_SIZE, Math.trunc(Number(p.limit)) || 0);
  const rows = matches.slice(0, limit);
  const s = govtStats(all, t);
  const density = (await cookies()).get("density")?.value === "compact" ? "compact" : "comfortable";
  const listUrl = p.limit ? limitHref("/govt", p, limit) : clearFiltersHref("/govt", p, []);
  const clearHref = clearFiltersHref("/govt", p, GOVT_FILTER_KEYS);
  const list = { rows, today: t, listUrl, orgCounts: excludableByOrg(all) };

  return (
    <div className="space-y-6">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader
        title="Government jobs"
        count={{ shown: matches.length, total: all.length }}
        description="Notices from official recruitment pages. Always read the notice before you apply."
        actions={
          <Popover
            align="end"
            title="How eligibility is checked"
            trigger={
              <Button variant="ghost" data-js-only="">
                How eligibility is checked
              </Button>
            }
          >
            <div className="space-y-2 text-body text-fg-muted">
              <p>Claude reads each official notice and copies out its requirements. Code then compares them with your details in profile/govt.yaml.</p>
              <p>“Check eligibility” means something couldn&apos;t be verified against the notice&apos;s own words.</p>
              <p>The pages to watch are listed in config/govt-sources.yaml.</p>
            </div>
          </Popover>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Eligible and open" value={s.eligible} context={`${s.maybe} more to check`} href="/govt?eligibility=yes" />
        <StatTile label="Closing within 7 days" value={s.dueThisWeek} />
        <StatTile label="Ready to apply" value={s.ready} href="/govt?status=ready_to_apply" />
        <StatTile label="Applied" value={s.applied} />
        <StatTile label="Couldn't read the notice" value={s.unreadable} context="Check these yourself" />
      </div>

      {/* Keyed by the URL, so removing a chip also clears its field. */}
      <FilterBar
        key={listUrl}
        action="/govt"
        hidden={{ status: p.status }}
        views={<SegmentedControl label="Status views" items={govtViews(all, p, t)} />}
        search={{ defaultValue: p.q, label: "Search organization, post and notes" }}
        moreLabel="Filter and sort"
        moreCount={countActive(p, GOVT_MORE_KEYS)}
        more={
          <>
            <Field label="Eligibility">
              <Select name="eligibility" defaultValue={p.eligibility ?? ""}>
                <option value="">Any eligibility</option>
                {["yes", "maybe", "no"].map((v) => (
                  <option key={v} value={v}>
                    {statusMeta("eligibility", v).label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Employer type">
              <Select name="level" defaultValue={p.level ?? ""}>
                <option value="">Any employer</option>
                {GOVT_LEVELS.map((v) => (
                  <option key={v} value={v}>
                    {levelLabel(v)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Kind of work">
              <Select name="category" defaultValue={p.category ?? ""}>
                <option value="">Any kind of work</option>
                {GOVT_ROLE_CATEGORIES.map((v) => (
                  <option key={v} value={v}>
                    {categoryLabel(v)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Closing">
              <Select name="due" defaultValue={p.due ?? ""}>
                <option value="">Any time</option>
                {["3", "7", "30"].map((v) => (
                  <option key={v} value={v}>{`Within ${v} days`}</option>
                ))}
              </Select>
            </Field>
            <Field label="Sort by">
              <Select name="sort" defaultValue={p.sort ?? "deadline"}>
                {Object.entries(GOVT_SORTS).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        }
        chips={activeFilterChips(p, GOVT_CHIPS, "/govt")}
        clearHref={clearHref}
      />

      {rows.length ? (
        <form id={FORM} action={govtBulk}>
          <input type="hidden" name="back" value={listUrl} />
          <SelectionProvider>
            <Card inset className="hidden md:block">
              <NoticeTable {...list} params={p} density={density} />
              <Pagination shown={rows.length} total={matches.length} moreHref={limitHref("/govt", p, limit + GOVT_PAGE_SIZE)} />
            </Card>
            <div className="md:hidden">
              <SelectAll label="Select all notices" showLabel />
              <NoticeCards {...list} className="space-y-3" />
              <Pagination shown={rows.length} total={matches.length} moreHref={limitHref("/govt", p, limit + GOVT_PAGE_SIZE)} />
            </div>
            <SelectionBar
              fallback={
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label="With the selected notices">
                    <Select name="bulk" defaultValue="">
                      <option value="" disabled>
                        Choose an action
                      </option>
                      <option value="shortlist">Shortlist</option>
                      <option value="ready">Move to apply queue</option>
                      {MORE_ACTIONS.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                      <option value="exclude">Exclude</option>
                      <option value="exclude_org">Exclude their organizations</option>
                    </Select>
                  </Field>
                  <Field label="Reason (to exclude)">
                    <Input name="reason" />
                  </Field>
                  <Button type="submit">Run action</Button>
                </div>
              }
            >
              <SubmitButton name="bulk" value="shortlist" variant="primary" size="sm" icon={<Star />} pendingLabel="Shortlisting…">
                Shortlist
              </SubmitButton>
              <SubmitButton name="bulk" value="ready" size="sm" icon={<Send />} pendingLabel="Moving…">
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
                sections={[{ items: MORE_ACTIONS.map((a) => ({ label: a.label, form: FORM, name: "bulk", value: a.value })) }]}
              />
              <BulkExclude kind="govt" />
            </SelectionBar>
          </SelectionProvider>
        </form>
      ) : (
        <Card inset>
          <EmptyState
            icon={Landmark}
            title={all.length ? "No notices match." : "No notices yet."}
            action={
              all.length ? (
                <ButtonLink href="/govt" variant="secondary">
                  Clear filters
                </ButtonLink>
              ) : undefined
            }
          >
            The daily run adds notices from your official sources.
          </EmptyState>
        </Card>
      )}
    </div>
  );
}
