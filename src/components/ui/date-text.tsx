import { formatDate, relativeTime } from "@/lib/ui/format";
import { isBlank } from "@/lib/ui/text";
import { displayZone } from "./zone";

/**
 * A date or time from the Sheet, in the display time zone (`dashboard.timezone`).
 * relative: "2 h ago", "yesterday", "12 Oct". date: "Wed, 28 Oct". datetime:
 * "28 Oct, 14:03". The full time is in the tooltip and `dateTime`. A blank value
 * renders nothing; an unreadable one renders a dash. It never slices ISO strings.
 */
export function DateText({ value, format = "relative", now, className }: { value: string | null | undefined; format?: "relative" | "date" | "datetime"; now?: Date; className?: string }) {
  if (isBlank(value)) return null;
  const v = String(value).trim();
  const tz = displayZone();
  const text = format === "relative" ? relativeTime(v, now ?? new Date(), tz) : formatDate(v, tz, format === "date" ? "long" : "datetime");
  if (text === "—") return <span className={className}>—</span>;
  return (
    <time dateTime={v} title={formatDate(v, tz, "datetime", true)} className={className}>
      {text}
    </time>
  );
}
