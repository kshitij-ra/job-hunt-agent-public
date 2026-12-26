import { CalendarClock } from "lucide-react";
import { deadlineKind, deadlineText, type DeadlineKind } from "@/lib/ui/bands";
import { cn } from "@/lib/ui/cn";
import { formatDate } from "@/lib/ui/format";
import { displayZone } from "./zone";

const TEXT: Record<DeadlineKind, string> = {
  urgent: "font-medium text-danger-text",
  soon: "text-warning-text",
  later: "text-fg-muted",
  past: "text-fg-subtle",
  none: "text-fg-subtle",
};

/**
 * Days to a closing date: "Closes in 2 days", "Closes today", "Closed 3 days
 * ago". Red within 3 days, amber within 7, quiet after it has passed. The text
 * and the calendar icon carry the urgency, not only the colour. `date` is the
 * closing date, shown in the tooltip.
 */
export function Deadline({ days, date }: { days: number | null | undefined; date?: string }) {
  const kind = deadlineKind(days);
  return (
    <span className={cn("inline-flex items-center gap-1 text-small", TEXT[kind])} title={date ? formatDate(date, displayZone(), "long", true) : undefined}>
      {kind === "urgent" && <CalendarClock size={14} strokeWidth={1.75} aria-hidden="true" />}
      {deadlineText(days)}
    </span>
  );
}
