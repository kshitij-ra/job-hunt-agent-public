import Link from "next/link";
import { EligibilityBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Deadline } from "@/components/ui/deadline";
import { daysUntil, deadlinesSoon, govtStats } from "@/lib/govt/logic";
import type { Row } from "@/lib/schema";
import { govtName } from "@/lib/ui/attention";
import { formatCount } from "@/lib/ui/format";

export function GovtSummary({ rows, today }: { rows: Row[]; today: string }) {
  const gs = govtStats(rows, today);
  const closing = deadlinesSoon(rows, today, 10).slice(0, 6);
  const facts = [
    { label: "Eligible", value: gs.eligible, href: "/govt?eligibility=yes" },
    { label: "To check", value: gs.maybe, href: "/govt?eligibility=maybe" },
    { label: "Closing in 7 days", value: gs.dueThisWeek, href: "/govt?due=7" },
    { label: "Ready to apply", value: gs.ready, href: "/govt?status=ready_to_apply" },
  ];
  return (
    <Card as="section" inset>
      <CardHeader
        title="Government jobs"
        actions={
          <Link className="rounded-sm text-small text-accent-text underline-offset-2 hover:underline" href="/govt">
            Government jobs →
          </Link>
        }
      />
      <ul className="grid grid-cols-2 gap-2 px-4 pb-3 md:grid-cols-4 md:px-5">
        {facts.map((f) => (
          <li key={f.label} className="min-w-0">
            <Link href={f.href} className="press block rounded-md bg-surface-2 px-3 py-2 hover:bg-surface-3">
              <span className="block text-title tabular-nums">{formatCount(f.value)}</span>
              <span className="block text-small text-fg-muted">{f.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {closing.length ? (
        <ul>
          {closing.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 border-t border-border px-4 py-2.5 md:flex-row md:items-center md:justify-between md:gap-4 md:px-5">
              <Link className="line-clamp-2 min-w-0 text-body wrap-break-word underline-offset-2 hover:underline" href={`/govt/${r.id}`}>
                {govtName(r)}
              </Link>
              <span className="flex shrink-0 flex-wrap items-center gap-2">
                <EligibilityBadge value={r.eligibility} />
                <Deadline days={daysUntil(r.application_end, today)} date={r.application_end} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-4 py-3 text-body text-fg-muted md:px-5">Nothing eligible closing in the next 10 days.</p>
      )}
    </Card>
  );
}
