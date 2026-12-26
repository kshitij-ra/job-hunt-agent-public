import { CalendarClock, CheckCircle2, CircleAlert, FileText, Hand, Mail, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { markFollowedUp } from "@/app/actions";
import { ButtonLink, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { Deadline } from "@/components/ui/deadline";
import { EmptyState } from "@/components/ui/empty-state";
import { SubmitButton } from "@/components/ui/submit-button";
import { ATTENTION_LIMIT, type AttentionItem, type AttentionKind } from "@/lib/ui/attention";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";
import type { Tone } from "@/lib/ui/status";

const ICON: Record<AttentionKind, LucideIcon> = {
  needs_me: Hand,
  govt_deadline: CalendarClock,
  materials_ready: FileText,
  follow_up: Mail,
  materials_stuck: TriangleAlert,
  overloaded: TriangleAlert,
  run_errors: CircleAlert,
};

const TINT = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
  progress: "bg-tone-progress-bg text-tone-progress-fg",
  attention: "bg-tone-attention-bg text-tone-attention-fg",
  warning: "bg-tone-warning-bg text-tone-warning-fg",
  success: "bg-tone-success-bg text-tone-success-fg",
  danger: "bg-tone-danger-bg text-tone-danger-fg",
} satisfies Record<Tone, string>;

function Action({ item, describedBy }: { item: AttentionItem; describedBy: string }) {
  const a = item.action;
  if (a.type === "follow_up") {
    return (
      <form action={markFollowedUp}>
        <input type="hidden" name="id" value={a.id} />
        <input type="hidden" name="back" value="/" />
        <SubmitButton size="sm" aria-describedby={describedBy}>
          {a.label}
        </SubmitButton>
      </form>
    );
  }
  if (a.external) {
    return (
      <a href={a.href} target="_blank" rel="noreferrer" aria-describedby={describedBy} className={buttonVariants({ size: "sm" })}>
        {a.label}
        <span className="sr-only">(opens in new tab)</span>
      </a>
    );
  }
  return (
    <ButtonLink href={a.href} size="sm" aria-describedby={describedBy}>
      {a.label}
    </ButtonLink>
  );
}

function Row({ item }: { item: AttentionItem }) {
  const Icon = ICON[item.kind];
  const id = `attention-${item.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const m = item.meta;
  return (
    <li className="flex gap-3 border-t border-border px-4 py-3 md:items-center md:px-5">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", TINT[item.tone])}>
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="min-w-0">
          <p id={id} className="line-clamp-3 text-body wrap-break-word">
            {item.summary.map((part, i) =>
              part.entity ? (
                <Link key={i} href={item.href} className="font-semibold underline-offset-2 hover:underline">
                  {part.text}
                </Link>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </p>
          {m && (
            <p className="text-small text-fg-muted wrap-break-word">
              {m.type === "text" && m.text}
              {m.type === "since" && (
                <>
                  {m.label} <DateText value={m.when} />
                </>
              )}
              {m.type === "deadline" && <Deadline days={m.days} date={m.date} />}
            </p>
          )}
        </div>
        <div className="shrink-0">
          <Action item={item} describedBy={id} />
        </div>
      </div>
    </li>
  );
}

/** The inbox. The first few show; the rest are in a native <details>, so it needs no script. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  const rest = items.slice(ATTENTION_LIMIT);
  return (
    <Card as="section" inset>
      <CardHeader title={items.length ? `Needs your attention (${formatCount(items.length)})` : "Needs your attention"} />
      {!items.length ? (
        <EmptyState icon={CheckCircle2} title="You're all caught up" className="pt-2">
          New matches appear after the next daily run.
        </EmptyState>
      ) : (
        <>
          <ul>
            {items.slice(0, ATTENTION_LIMIT).map((item) => (
              <Row key={item.key} item={item} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer border-t border-border px-4 py-3 text-small text-accent-text underline-offset-2 hover:underline md:px-5">
                <span className="group-open:hidden">Show all ({formatCount(items.length)})</span>
                <span className="hidden group-open:inline">Show fewer</span>
              </summary>
              <ul>
                {rest.map((item) => (
                  <Row key={item.key} item={item} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
