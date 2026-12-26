import { actorLabel } from "@/lib/ui/labels";
import { statusMeta } from "@/lib/ui/status";
import { fieldLabel, groupHistory, type HistoryRow } from "@/lib/ui/timeline";
import { StatusBadge } from "./badge";
import { DateText } from "./date-text";

/** One side of a change: a status becomes a badge, anything else is clamped text with the whole value in its tooltip. */
function Value({ field, value }: { field: string; value: string }) {
  if (!value.trim()) return <span className="text-fg-subtle">empty</span>;
  if (field === "status") return <StatusBadge status={value} kind="govt" />;
  return (
    <span className="line-clamp-2 wrap-break-word" title={value}>
      {value}
    </span>
  );
}

/**
 * The history tab as a list, newest first. Changes by the same actor within a
 * minute are one entry. The old value is struck through and quiet; the new one
 * is the badge or text.
 */
export function Timeline({ rows, now, emptyText = "No changes yet." }: { rows: HistoryRow[]; now?: Date; emptyText?: string }) {
  const entries = groupHistory(rows);
  if (!entries.length) return <p className="text-body text-fg-muted">{emptyText}</p>;
  return (
    <ol className="flex flex-col gap-4">
      {entries.map((e, i) => (
        <li key={`${e.ts}-${i}`} className="flex flex-col gap-1">
          <p className="text-small text-fg-muted">
            <DateText value={e.ts} now={now} className="tabular-nums" /> · {actorLabel(e.actor)}
          </p>
          <ul className="flex flex-col gap-1">
            {e.changes.map((c, j) => (
              <li key={`${c.field}-${j}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body">
                <span className="text-fg-muted">{fieldLabel(c.field)}</span>
                {c.old.trim() && (
                  <>
                    <span className="text-fg-subtle line-through">{c.field === "status" ? statusMeta("govt", c.old).label : <span className="line-clamp-1 inline-block max-w-64 align-bottom">{c.old}</span>}</span>
                    <span aria-hidden="true" className="text-fg-subtle">→</span>
                    <span className="sr-only">changed to</span>
                  </>
                )}
                <Value field={c.field} value={c.new} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
