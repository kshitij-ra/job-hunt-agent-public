/** Follow-ups page logic: the note to copy and what is still waiting. Pure. */
import { addDays } from "../dashboard/logic";
import type { Row } from "../schema";

/**
 * A short follow-up note, filled from the row and your name only. `appliedOn` is
 * already formatted ("28 Oct"). There's no placeholder for a personal line:
 * a forgotten "[add a line]" would go out to the recruiter, so the page asks for it instead.
 */
export function followUpNote({ company, title, appliedOn, name }: { company: string; title: string; appliedOn?: string; name?: string }): string {
  const to = company.trim() ? `Hi hiring team at ${company.trim()},` : "Hi,";
  const role = title.trim() ? `the ${title.trim()} role` : "a role with you";
  const applied = appliedOn ? `I applied for ${role} on ${appliedOn}` : `I recently applied for ${role}`;
  return [to, `${applied} and wanted to check in. I'm still very interested.`, `Thanks for your time,${name?.trim() ? `\n${name.trim()}` : ""}`].join("\n\n");
}

/** The day a follow-up falls due (YYYY-MM-DD), or "" when there's nothing to count from. */
export function followUpDate(row: Row, followUpDays: number): string {
  return row.follow_up_date || (row.applied_date ? addDays(row.applied_date, followUpDays) : "");
}

/** Applications waiting for a reply that aren't due now, and the next due date among those you can still follow up. */
export function waitingFollowUps(rows: readonly Row[], due: readonly Row[], followUpDays: number, maxFollowUps: number): { count: number; next: string | null } {
  const dueIds = new Set(due.map((r) => r.id));
  const waiting = rows.filter((r) => r.status === "applied" && !dueIds.has(r.id));
  const dates = waiting
    .filter((r) => !r.response_date && Number(r.follow_up_count || 0) < maxFollowUps)
    .map((r) => followUpDate(r, followUpDays))
    .filter(Boolean)
    .sort();
  return { count: waiting.length, next: dates[0] ?? null };
}
