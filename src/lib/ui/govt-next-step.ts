/** "What do I do with this notice?". Pure: the notice page draws what this returns. */
import type { Row } from "../schema";
import { daysLeftLabel, formatDate } from "./format";
import type { IconName, Tone } from "./status";

/** What the page can offer. It drops the ones it has no link for. */
export type GovtStepAction = "read" | "build_kit" | "recheck" | "open_apply" | "open_kit" | "open_notice" | "see_criteria";

export interface GovtStep {
  title: string;
  body: string;
  tone: Tone;
  icon: IconName;
  /** The first one is the main action. */
  actions: GovtStepAction[];
}

export interface GovtStepInput {
  row: Row;
  /** Days to the last date; negative when it has passed, null when unknown. */
  days: number | null;
  /** The notice's criteria are stored (without them there is nothing to check or build). */
  hasNotice: boolean;
  /** profile/govt.yaml exists. */
  hasProfile: boolean;
}

const sentence = (s: string) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);

export function govtNextStep({ row, days, hasNotice, hasProfile }: GovtStepInput): GovtStep {
  const step = (title: string, body: string, tone: Tone, icon: IconName, ...actions: GovtStepAction[]): GovtStep => ({ title, body, tone, icon, actions });
  const number = row.application_no ? ` Your application number is ${row.application_no}.` : "";

  // Your progress decides first: after applying, the notice's own state no longer matters.
  switch (row.status) {
    case "needs_me":
      return step("This application needs you", sentence(row.needs_me_reason) || "The apply agent is stuck. See the notes for details.", "attention", "Hand", "open_apply", "open_kit");
    case "applied":
      return step("Applied. Watch for the exam date", `The official site announces the next stage.${number}`, "progress", "MailCheck", "open_notice");
    case "exam_scheduled": {
      const when = /^\d{4}-\d{2}-\d{2}$/.test(row.exam_date) ? formatDate(row.exam_date, "UTC", "long") : row.exam_date;
      return step("Prepare for the exam", `${when ? `The exam is on ${when}.` : "The exam date is on the official site."}${number}`, "success", "CalendarCheck", "open_notice", "open_kit");
    }
    case "selected":
      return step("You were selected", `Follow the joining instructions on the official site.${number}`, "success", "Award", "open_notice");
    case "rejected":
      return step("This application is closed", "You weren't selected. There's nothing more to do here.", "neutral", "XCircle");
    case "excluded":
      return step("This notice is excluded", `${row.excluded_reason ? `Reason: ${sentence(row.excluded_reason)} ` : ""}Change its status to bring it back.`, "neutral", "EyeOff");
    case "missed":
      return step("The deadline has passed", "No application was recorded. If you did apply, change the status to Applied.", "neutral", "CalendarX", "open_notice");
  }

  if (days !== null && days < 0) return step("Applications have closed", `${daysLeftLabel(days)}. Check the official site in case the date was extended.`, "neutral", "CalendarX", "open_notice");

  if (!hasNotice) {
    if (row.doc_status === "unreachable") return step("Check the notice yourself", "The official site didn't respond. Open the notice, or try reading it again.", "warning", "TriangleAlert", "open_notice", "read");
    if (row.doc_status === "no_link") return step("Find the official notice", "No link to it was found. Look on the organization's site, or try reading it again.", "warning", "TriangleAlert", "open_notice", "read");
    return step("Read the notice", "Your eligibility can't be checked until the official notice is read. The daily run does it, or start it now.", "info", "FileText", "read", "open_notice");
  }

  if (!hasProfile) return step("Add your details for government jobs", "profile/govt.yaml is missing, so eligibility can't be checked and the application kit can't be built.", "warning", "TriangleAlert", "open_notice");

  const closing = days === null ? "" : ` ${daysLeftLabel(days)}.`;
  if (row.eligibility === "no") return step("You don't meet a requirement", "See which one below. If your details changed, check your eligibility again.", "neutral", "MinusCircle", "see_criteria", "recheck");

  const unsure = row.eligibility !== "yes";
  if (!row.kit_link)
    return unsure
      ? step("Check what couldn't be verified", `Compare the open criteria with the official notice, then build the application kit.${closing}`, "warning", "HelpCircle", "open_notice", "build_kit", "see_criteria")
      : step("Build the application kit", `It lists the dates, the documents to upload and every form value from your profile.${closing}`, "info", "FileText", "build_kit", "open_notice");

  if (row.status === "applying") return step("The apply agent is filling the form", `The application kit has every value it needs.${closing}`, "progress", "Bot", "open_kit", "open_apply");
  return step("Apply on the official site", `Your application kit is ready.${unsure ? " Some criteria couldn't be verified, so check them first." : ""}${closing}`, unsure ? "warning" : "success", "Send", "open_apply", "open_kit");
}
