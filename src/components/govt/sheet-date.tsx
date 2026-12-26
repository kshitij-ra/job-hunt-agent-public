import { DateText } from "@/components/ui/date-text";
import { cn } from "@/lib/ui/cn";

/**
 * A date column of `govt_jobs`. Notices sometimes give only a month ("March 2027"); that shows as written,
 * because parsing it would invent a day.
 */
export function SheetDate({ value, className }: { value: string; className?: string }) {
  const v = (value ?? "").trim();
  if (!v) return null;
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? <DateText value={v} format="date" className={cn("tabular-nums", className)} /> : <span className={className}>{v}</span>;
}
