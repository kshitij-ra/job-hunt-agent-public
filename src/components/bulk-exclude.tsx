"use client";

import { EyeOff } from "lucide-react";
import { listFormat, plural } from "@/lib/ui/format";
import { ConfirmSubmit } from "./ui/confirm-submit";
import { useSelection } from "./ui/selection";

/**
 * The two "exclude" buttons of a selection bar: the rows themselves, or every row
 * of their companies (organizations, for government notices). Each asks first and
 * says how many rows it touches. The counts come from the checked
 * boxes: give each `ids` checkbox `data-group` (the company) and `data-group-count`
 * (how many rows the exclusion would mark). The server recounts and reports the real number.
 */
export function BulkExclude({ kind }: { kind: "jobs" | "govt" }) {
  const { count, groups } = useSelection();
  const names = Object.keys(groups);
  const affected = Object.values(groups).reduce((a, b) => a + b, 0);
  const govt = kind === "govt";
  const row = govt ? "notice" : "job";
  const [one, many] = govt ? ["organization", "organizations"] : ["company", "companies"];
  return (
    <>
      <ConfirmSubmit
        name="bulk"
        value="exclude"
        size="sm"
        tone="danger"
        icon={<EyeOff />}
        title={`Exclude ${plural(count, row)}?`}
        description={`${count === 1 ? "It'll" : "They'll"} be hidden from your lists. You can restore ${count === 1 ? "it" : "them"} from the Excluded view.`}
        confirmLabel={`Exclude ${row}s`}
        reason={{ name: "reason", label: "Reason (optional)" }}
      >
        Exclude…
      </ConfirmSubmit>
      <ConfirmSubmit
        name="bulk"
        value={govt ? "exclude_org" : "exclude_company"}
        size="sm"
        tone="danger"
        title={`Exclude ${plural(names.length, one, many)}?`}
        description={
          names.length
            ? `${listFormat(names)}: ${plural(affected, row)} will be marked excluded, and future ${govt ? "runs" : "searches"} will skip ${names.length === 1 ? `this ${one}` : `these ${many}`}. Undo it in Settings.`
            : `The ${one} isn't known yet for ${count === 1 ? "this" : "these"} ${row}${count === 1 ? "" : "s"}, so nothing would be excluded.`
        }
        confirmLabel={`Exclude ${many}`}
        cancelLabel="Keep them"
        reason={{ name: "reason", label: "Reason (optional)" }}
      >
        {`Exclude their ${many}…`}
      </ConfirmSubmit>
    </>
  );
}
