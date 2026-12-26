import { saveNotes } from "@/app/actions";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Timeline } from "@/components/ui/timeline";
import type { Row } from "@/lib/schema";
import { plural } from "@/lib/ui/format";
import type { HistoryRow } from "@/lib/ui/timeline";

/** The Activity tab: your notes and every recorded change. */
export function JobActivity({ row, history, back }: { row: Row; history: Row[]; back: string }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Notes" />
        {row.needs_me_reason && (
          <Callout tone="attention" title="The apply agent asked for" className="mb-3">
            <span className="wrap-break-word">{row.needs_me_reason}</span>
          </Callout>
        )}
        <form action={saveNotes} className="space-y-3">
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="back" value={back} />
          <Field label="Notes about this job" labelHidden>
            <Textarea key={row.notes} name="notes" rows={6} defaultValue={row.notes} className="field-sizing-content" />
          </Field>
          <SubmitButton>Save notes</SubmitButton>
        </form>
      </Card>
      <Card>
        <CardHeader title="History" description={history.length ? plural(history.length, "change") : undefined} />
        <Timeline rows={history as unknown as HistoryRow[]} />
      </Card>
    </div>
  );
}
