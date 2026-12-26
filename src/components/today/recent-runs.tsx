import { Card, CardHeader } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { Row } from "@/lib/schema";
import { splitErrors } from "@/lib/ui/attention";
import { parseBySource } from "@/lib/ui/charts";
import { formatCount, plural } from "@/lib/ui/format";
import { foundByLabel, sourceLabel } from "@/lib/ui/labels";

const COUNTS = [
  ["fetched", "Fetched"],
  ["passed_filters", "Passed filters"],
  ["new_jobs", "New"],
  ["scored", "Scored"],
] as const;

const count = (v: string | undefined) => (v ? formatCount(Number(v)) : "—");
const breakdown = (r: Row) => parseBySource(r.by_source).map((s) => `${sourceLabel(s.source)} ${formatCount(s.count)}`).join(", ");

/** The first error clamped; opening it shows every one in full, with no hover needed. */
function Errors({ errors }: { errors: string }) {
  const list = splitErrors(errors);
  if (!list.length) return <span className="text-fg-subtle">None</span>;
  return (
    <details className="group min-w-0 text-small">
      <summary className="cursor-pointer rounded-sm text-danger-text pointer-coarse:py-3">
        {plural(list.length, "error")}
        <span className="line-clamp-2 text-fg-muted wrap-anywhere group-open:hidden">{list[0]}</span>
      </summary>
      <ul className="mt-1 space-y-2 text-fg-muted">
        {list.map((e, i) => (
          <li key={i} className="whitespace-pre-wrap wrap-anywhere">
            {e}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function RecentRuns({ runs }: { runs: Row[] }) {
  const recent = [...runs].sort((a, b) => (b.started ?? "").localeCompare(a.started ?? "")).slice(0, 5);
  return (
    <Card as="section" inset id="runs">
      <CardHeader title="Recent runs" />
      {!recent.length ? (
        <p className="px-4 pt-2 pb-8 text-center text-body text-fg-muted md:px-5">
          No runs yet. Run <code className="font-mono">npm run daily</code> or wait for the schedule.
        </p>
      ) : (
        <>
          <div className="max-md:hidden">
            <Table caption="The five most recent pipeline runs">
              <THead>
                <tr>
                  <Th>Started</Th>
                  <Th>By</Th>
                  {COUNTS.map(([key, label]) => (
                    <Th key={key} numeric>
                      {label}
                    </Th>
                  ))}
                  <Th>Errors</Th>
                </tr>
              </THead>
              <TBody>
                {recent.map((r) => (
                  <Tr key={r.run_id}>
                    <Td className="whitespace-nowrap">
                      <DateText value={r.started} format="datetime" />
                    </Td>
                    <Td className="whitespace-nowrap">{foundByLabel(r.found_by)}</Td>
                    {COUNTS.map(([key]) => (
                      <Td key={key} numeric>
                        {key === "fetched" && r.by_source ? (
                          <span title={breakdown(r)} className="underline decoration-border-strong decoration-dotted underline-offset-4">
                            {count(r[key])}
                            <span className="sr-only"> ({breakdown(r)})</span>
                          </span>
                        ) : (
                          count(r[key])
                        )}
                      </Td>
                    ))}
                    <Td className="w-2/5 max-w-0">
                      <Errors errors={r.errors} />
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
          <ul className="md:hidden">
            {recent.map((r) => (
              <li key={r.run_id} className="space-y-1 border-t border-border px-4 py-3">
                <p className="text-body font-medium">
                  <DateText value={r.started} format="datetime" /> <span className="font-normal text-fg-muted">· {foundByLabel(r.found_by)}</span>
                </p>
                <dl className="flex flex-wrap gap-x-4 gap-y-1 text-small">
                  {COUNTS.map(([key, label]) => (
                    <div key={key} className="flex gap-1">
                      <dt className="text-fg-muted">{label}</dt>
                      <dd className="tabular-nums">{count(r[key])}</dd>
                    </div>
                  ))}
                </dl>
                {r.by_source && <p className="text-small text-fg-subtle wrap-break-word">{breakdown(r)}</p>}
                <Errors errors={r.errors} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
