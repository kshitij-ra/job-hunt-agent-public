import { ArrowDown, ArrowUpDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { EligibilityBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Deadline } from "@/components/ui/deadline";
import { Checkbox } from "@/components/ui/field";
import { SelectAll } from "@/components/ui/selection";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { daysUntil } from "@/lib/govt/logic";
import type { Row } from "@/lib/schema";
import { withParams, type Params } from "@/lib/ui/filters";
import { plural } from "@/lib/ui/format";
import { noticeHref } from "@/lib/ui/govt-filters";
import { categoryLabel, levelLabel } from "@/lib/ui/labels";
import { SheetDate } from "./sheet-date";

/** Short warnings for a list row; the notice page explains each one. */
const DOC_WARNING: Record<string, string> = {
  scanned: "Scanned notice",
  mirror: "Read from a copy",
  unreachable: "Read from summary",
  no_link: "No official notice",
};

export interface NoticeListProps {
  rows: Row[];
  today: string;
  /** The list's own URL, so a notice can link back to it. */
  listUrl: string;
  /** Notices an "exclude organization" would mark, by organization. */
  orgCounts: Map<string, number>;
}

const heading = (r: Row) => (r.organization ? `${r.organization}: ${r.post_names || r.title}` : r.title || r.post_names);

function metaLine(r: Row): string {
  const n = Number(r.vacancies);
  return [r.level && levelLabel(r.level), r.state, r.role_category && categoryLabel(r.role_category), n > 0 && plural(n, "post"), r.advt_no && `Advt ${r.advt_no}`].filter(Boolean).join(" · ");
}

function RowCheckbox({ r, orgCounts }: { r: Row; orgCounts: Map<string, number> }) {
  return <Checkbox name="ids" value={r.id} label={`Select ${heading(r)}`} labelHidden data-group={r.organization || undefined} data-group-count={orgCounts.get(r.organization) ?? 0} />;
}

function Title({ r, listUrl }: { r: Row; listUrl: string }) {
  const text = heading(r);
  return (
    <Link href={noticeHref(r.id, listUrl)} title={text} className="line-clamp-2 font-medium wrap-break-word text-accent-text underline-offset-2 hover:underline">
      {text}
    </Link>
  );
}

const DocWarning = ({ r }: { r: Row }) => (DOC_WARNING[r.doc_status] ? <span className="text-small text-warning-text">{DOC_WARNING[r.doc_status]}</span> : null);

/** The list sorts one way per column (soonest, best), so these are plain links rather than the two-way `SortHeader`. */
function SortTh({ label, sort, dir, params, numeric }: { label: string; sort: string; dir: "ascending" | "descending"; params: Params; numeric?: boolean }) {
  const on = (params.sort ?? "deadline") === sort;
  const Icon = !on ? ArrowUpDown : dir === "ascending" ? ArrowUp : ArrowDown;
  return (
    <Th numeric={numeric} aria-sort={on ? dir : undefined}>
      <Link href={withParams("/govt", params, { sort: sort === "deadline" ? undefined : sort })} className="press inline-flex items-center gap-1 rounded-sm hover:text-fg">
        {label}
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" className={on ? "text-fg" : "text-fg-subtle"} />
        <span className="sr-only">{on ? `, sorted ${dir}` : `. Sort ${dir}`}</span>
      </Link>
    </Th>
  );
}

/** From `md` up. Its checkboxes and the cards' share a name; the hidden rendering's can't be ticked. */
export function NoticeTable({ rows, today, listUrl, orgCounts, params, density }: NoticeListProps & { params: Params; density: "comfortable" | "compact" }) {
  return (
    <Table caption="Government notices" density={density}>
      <THead>
        <tr>
          <th scope="col" className="w-10 border-b border-border bg-surface-2 p-0">
            <SelectAll label="Select all notices" />
          </th>
          <Th>Eligibility</Th>
          <Th>Notice</Th>
          <Th>Status</Th>
          <SortTh label="Closes" sort="deadline" dir="ascending" params={params} />
          <Th>Fee</Th>
          <SortTh label="Relevance" sort="relevance" dir="descending" params={params} numeric />
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <Tr key={r.id}>
            <Td className="w-10 p-0">
              <RowCheckbox r={r} orgCounts={orgCounts} />
            </Td>
            <Td>
              <div className="flex flex-col items-start gap-1">
                <EligibilityBadge value={r.eligibility} />
                <DocWarning r={r} />
              </div>
            </Td>
            <Td className="max-w-md min-w-64">
              <Title r={r} listUrl={listUrl} />
              <p className="mt-0.5 text-small wrap-break-word text-fg-muted">{metaLine(r)}</p>
              {r.eligibility_reasons && (
                <p className="mt-0.5 line-clamp-2 text-small wrap-break-word text-fg-subtle" title={r.eligibility_reasons}>
                  {r.eligibility_reasons}
                </p>
              )}
            </Td>
            <Td>
              <StatusBadge status={r.status} kind="govt" />
            </Td>
            <Td className="whitespace-nowrap">
              <SheetDate value={r.application_end} className="block" />
              <Deadline days={daysUntil(r.application_end, today)} date={r.application_end} />
            </Td>
            <Td className="text-small text-fg-muted">{r.fee_for_me}</Td>
            <Td numeric>{r.relevance}</Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}

function NoticeCard({ r, today, listUrl, orgCounts }: { r: Row } & Omit<NoticeListProps, "rows">) {
  return (
    <Card as="li" className="flex gap-1 pl-1 has-[input[name=ids]:checked]:bg-accent-subtle">
      <div className="-mt-2.5 shrink-0 pointer-coarse:-mt-3 pointer-coarse:[&>label]:size-11">
        <RowCheckbox r={r} orgCounts={orgCounts} />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <Title r={r} listUrl={listUrl} />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <EligibilityBadge value={r.eligibility} />
          <StatusBadge status={r.status} kind="govt" />
          <DocWarning r={r} />
        </div>
        <p className="text-small wrap-break-word text-fg-muted">{metaLine(r)}</p>
        {r.eligibility_reasons && <p className="line-clamp-2 text-small wrap-break-word text-fg-subtle">{r.eligibility_reasons}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-fg-muted">
          <Deadline days={daysUntil(r.application_end, today)} date={r.application_end} />
          {r.fee_for_me && <span>Fee {r.fee_for_me}</span>}
          {r.relevance && <span className="tabular-nums">Relevance {r.relevance}</span>}
        </div>
      </div>
    </Card>
  );
}

export function NoticeCards({ rows, className, ...rest }: NoticeListProps & { className?: string }) {
  return (
    <ul aria-label="Government notices" className={className}>
      {rows.map((r) => (
        <NoticeCard key={r.id} r={r} {...rest} />
      ))}
    </ul>
  );
}
