import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { isBlank } from "@/lib/ui/text";

export interface DescriptionItem {
  term: string;
  value: ReactNode;
  /** Shown when the value is empty. Only for absence that is itself information ("No red flags"); otherwise the row is left out. */
  emptyText?: string;
}

const LAYOUT = {
  stacked: { list: "flex flex-col gap-3", row: "flex flex-col gap-0.5" },
  inline: { list: "flex flex-col gap-2", row: "flex flex-wrap items-baseline gap-x-3 sm:grid sm:grid-cols-[10rem_1fr]" },
  grid: { list: "grid gap-x-6 gap-y-3 sm:grid-cols-2", row: "flex flex-col gap-0.5" },
} as const;

/**
 * Label and value pairs as a real `<dl>`. A row whose value is empty is left
 * out altogether (never "—"), unless it has `emptyText`.
 */
export function DescriptionList({ items, layout = "stacked", className }: { items: DescriptionItem[]; layout?: keyof typeof LAYOUT; className?: string }) {
  const rows = items.filter((i) => !isBlank(i.value) || i.emptyText);
  if (!rows.length) return null;
  const l = LAYOUT[layout];
  return (
    <dl className={cn(l.list, className)}>
      {rows.map((i) => (
        <div key={i.term} className={l.row}>
          <dt className="text-caption text-fg-muted">{i.term}</dt>
          <dd className={cn("min-w-0 text-body wrap-break-word", isBlank(i.value) && "text-fg-subtle")}>{isBlank(i.value) ? i.emptyText : i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
