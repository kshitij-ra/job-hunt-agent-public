/** The words server actions answer with. Pure, so they're tested; `actions.ts` sends them as toasts. */
import { formatDate, listFormat, plural } from "./format";
import { statusMeta } from "./status";

/** After a status change. `followUp` is the follow-up date the row now has (YYYY-MM-DD). */
export function statusMessage(kind: "job" | "govt", status: string, followUp = ""): string {
  if (status === "applied") return `Marked as applied${followUp ? `. Follow-up reminder set for ${formatDate(followUp, "UTC")}` : ""}`;
  if (status === "offer") return "Offer received!";
  if (status === "selected") return "Selected!";
  return `Moved to ${statusMeta(kind, status).label}`;
}

export function bulkStatusMessage(kind: "job" | "govt", n: number, status: string): string {
  const rows = plural(n, kind === "govt" ? "notice" : "job");
  return status === "applied" ? `Marked ${rows} as applied` : `${rows} moved to ${statusMeta(kind, status).label}`;
}

/** "Excluded Acme and Foo: 14 jobs hidden, and future searches skip them" */
export function excludedGroupsMessage(kind: "job" | "govt", names: string[], hidden: number): string {
  if (!names.length) return "Nothing to exclude: the organization isn't known yet";
  const it = names.length === 1 ? "it" : "them";
  return `Excluded ${listFormat(names)}: ${plural(hidden, kind === "govt" ? "notice" : "job")} hidden, and future ${kind === "govt" ? "runs" : "searches"} skip ${it}`;
}

/** On-demand runs need RUNNER or GitHub settings; without them, the command to run by hand. */
export function notSetUp(command: string): string {
  return `On-demand runs aren't set up here. Run ${command} on your PC`;
}

export const SCORE_ERROR = "Enter a number from 0 to 100, or leave it empty to use the AI score.";
export function scoreMessage(my: string): string {
  return my ? `Your score saved: ${my}` : "Your score cleared. The AI score is used";
}

export const GONE = { job: "That job isn't in the Sheet any more", govt: "That notice isn't in the Sheet any more" } as const;
