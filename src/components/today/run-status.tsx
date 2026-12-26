import { DateText } from "@/components/ui/date-text";
import type { Row } from "@/lib/schema";
import { splitErrors } from "@/lib/ui/attention";
import { formatCount, plural } from "@/lib/ui/format";

/** The header's one line about the last run; it jumps to the runs table. */
export function RunStatus({ run }: { run: Row | undefined }) {
  if (!run) return <p className="text-small text-fg-muted">No runs yet</p>;
  const errors = splitErrors(run.errors).length;
  return (
    <a href="#runs" className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 rounded-sm py-1 text-small text-fg-muted underline-offset-2 hover:underline pointer-coarse:min-h-11">
      {errors > 0 && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-tone-danger-solid" />}
      <span className={errors ? "font-medium text-danger-text" : undefined}>{errors ? `Last run had ${plural(errors, "error")}` : "Last run"}</span>
      <DateText value={run.started} />
      <span aria-hidden="true">·</span>
      <span>{formatCount(Number(run.new_jobs || 0))} new</span>
      {!errors && (
        <>
          <span aria-hidden="true">·</span>
          <span>no errors</span>
        </>
      )}
    </a>
  );
}
