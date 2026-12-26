/** Turns a thrown error into plain words for the error page and the error toasts. Pure. */

export type ErrorKind = "sheet" | "auth" | "unknown";
export interface FriendlyError {
  kind: ErrorKind;
  /** One sentence: what went wrong. */
  reason: string;
  /** One sentence: what to do about it. */
  fix: string;
}

const AUTH = /not signed in|invalid_grant|invalid_client|unauthenticated|\b401\b|could not load the default credentials|permission_denied|\b403\b/i;
const SHEET = /quota|rate limit|\b429\b|\b50[0234]\b|unavailable|econn|etimedout|enotfound|eai_again|fetch failed|socket hang up|network|timeout|timed out|spreadsheet|requested entity was not found|unable to parse range/i;

export function friendlyError(e: unknown): FriendlyError {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e ?? "");
  if (/not signed in/i.test(text)) return { kind: "auth", reason: "Your sign-in expired.", fix: "Sign in again, then retry." };
  if (AUTH.test(text)) return { kind: "auth", reason: "Google refused the request.", fix: "Check that the Sheet is shared with the service account, and that the credentials are current." };
  if (SHEET.test(text)) return { kind: "sheet", reason: "The Google Sheet didn't respond.", fix: "Check your connection, then try again." };
  return { kind: "unknown", reason: "Something went wrong.", fix: "Try again. If it keeps happening, check the details." };
}

/** "Couldn't save. The Google Sheet didn't respond. Try again" */
export function saveFailed(e: unknown): string {
  const f = friendlyError(e);
  if (f.kind === "unknown") {
    const detail = e instanceof Error ? e.message.split("\n")[0].slice(0, 160) : "";
    return `Couldn't finish that${detail ? `: ${detail}` : ""}. Try again`;
  }
  return `Couldn't save. ${f.reason} ${f.kind === "sheet" ? "Try again" : f.fix.replace(/\.$/, "")}`;
}
