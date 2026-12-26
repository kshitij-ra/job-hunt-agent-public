/**
 * What to do with a job next: the first rule that
 * matches wins. Pure. It returns words, a tone and a `kind`; the page maps the
 * kind to forms and links (src/components/job/next-step.tsx).
 */
import { finalOf, followUpsDue } from "../dashboard/logic";
import { parseMissingSkills } from "../scoring";
import type { Row } from "../schema";
import { formatDate, listFormat, plural, relativeTime } from "./format";
import { statusMeta, type IconName, type Tone } from "./status";

export type NextStepKind =
  | "posting_closed"
  | "needs_me"
  | "applying"
  | "learn_first"
  | "materials_running"
  | "materials_stuck"
  | "review_materials"
  | "generate"
  | "queue_approved"
  | "apply"
  | "apply_without_materials"
  | "follow_up"
  | "waiting"
  | "responded"
  | "unscored"
  | "undecided"
  | "weak_match"
  | "closed_out";

export interface NextStep {
  kind: NextStepKind;
  title: string;
  body: string;
  tone: Tone;
  icon: IconName;
}

export interface NextStepContext {
  /** YYYY-MM-DD, as the Sheet's dates are written. */
  today: string;
  now: Date;
  /** The display time zone (`dashboard.timezone`). */
  tz: string;
  followUpDays: number;
  maxFollowUps: number;
  shortlistThreshold: number;
}

/** A materials run takes minutes; after this long it has most likely died. */
export const STUCK_MS = 2 * 3_600_000;

/** Before anything is submitted. After that, a closed posting or an unreviewed resume no longer matters. */
const SUBMITTED = ["applied", "interview", "offer", "rejected", "excluded"];

const sentence = (s: string) => {
  const t = s.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
};

/** The skills to learn first: the scorer's list, or the quick gaps it was made from. */
function quickSkills(row: Row): string[] {
  const listed = (row.quick_learn_skills ?? "").split(";").map((s) => s.trim()).filter(Boolean);
  return listed.length ? listed : parseMissingSkills(row.missing_skills).filter((g) => g.gap_type === "quick_learn").map((g) => g.skill);
}

/** The gap that hurts most: a hard one before a medium one before a quick one. */
function topGap(row: Row): string {
  const gaps = parseMissingSkills(row.missing_skills);
  const g = gaps.find((x) => x.gap_type === "hard") ?? gaps.find((x) => x.gap_type === "medium") ?? gaps[0];
  return g ? `The biggest gap is ${g.skill} (${statusMeta("gap", g.gap_type).label.toLowerCase()}).` : "";
}

export function nextStep(row: Row, ctx: NextStepContext): NextStep {
  const status = row.status || "new";
  const materials = row.materials_status || "none";
  const step = (kind: NextStepKind, title: string, body: string, tone: Tone, icon: IconName): NextStep => ({ kind, title, body, tone, icon });
  const date = (d: string) => formatDate(d, ctx.tz);

  if (row.liveness === "closed" && !SUBMITTED.includes(status))
    return step("posting_closed", "This posting looks closed", "Check it before you spend more time here. If it's gone, exclude the job.", "warning", "Ban");

  if (status === "needs_me") return step("needs_me", "The apply agent needs you", sentence(row.needs_me_reason ?? "") || "It didn't say why. Check the notes.", "attention", "Hand");

  if (status === "applying")
    return step(
      "applying",
      "The apply agent is on it",
      row.needs_me_reason ? `It continues from: ${row.needs_me_reason}` : "Mark the job as applied if you submit the application yourself.",
      "progress",
      "Bot",
    );

  if (status === "excluded") return step("closed_out", "Excluded", sentence(row.excluded_reason ?? "") || "This job is hidden from your lists.", "neutral", "EyeOff");
  if (status === "rejected") return step("closed_out", "Rejected", "Nothing more to do here.", "neutral", "XCircle");
  if (status === "offer") return step("responded", "Offer", "Congratulations. Keep the terms and the dates to answer by in your notes.", "success", "Award");
  if (status === "interview") return step("responded", "Interview stage", "Keep the dates, names and questions in your notes.", "success", "MessagesSquare");

  if (status === "applied") {
    const sent = Number(row.follow_up_count || 0);
    if (followUpsDue([row], ctx.today, ctx.followUpDays, ctx.maxFollowUps).length) {
      const since = row.applied_date ? `You applied on ${date(row.applied_date)}` : "You applied";
      return step("follow_up", `Follow up with ${row.company || "the company"}`, `${since} and haven't logged a reply.`, "attention", "Clock");
    }
    const applied = row.applied_date ? `Applied on ${date(row.applied_date)}. ` : "";
    const rest =
      sent >= ctx.maxFollowUps
        ? `You've followed up ${plural(sent, "time")}, so there's nothing more to send.`
        : row.follow_up_date
          ? `Follow up on ${date(row.follow_up_date)} if they haven't replied.`
          : "Change the status when they reply.";
    return step("waiting", "Waiting to hear back", applied + rest, "progress", "MailCheck");
  }

  if (status === "prep_first") {
    const skills = quickSkills(row);
    return step(
      "learn_first",
      skills.length ? `Learn ${listFormat(skills)} first` : "Learn the missing skills first",
      "It's a strong match once you close this gap.",
      "warning",
      "BookOpen",
    );
  }

  // From here on: new, shortlisted, ready_to_apply, or a value this version doesn't know.
  if (materials === "queued" || materials === "generating") {
    const at = Date.parse(row.last_updated ?? "");
    const when = Number.isNaN(at) ? "" : relativeTime(row.last_updated, ctx.now, ctx.tz);
    if (!Number.isNaN(at) && ctx.now.getTime() - at > STUCK_MS)
      return step("materials_stuck", "Materials are taking too long", `The last update was ${when}. The run may have stopped; you can start it again.`, "warning", "TriangleAlert");
    return step("materials_running", "Materials are being generated", `${when ? `Last update ${when}. ` : ""}Refresh in a few minutes.`, "info", "Clock");
  }
  if (materials === "ready")
    return step(
      "review_materials",
      "Review and approve your materials",
      status === "ready_to_apply" ? "The job is in the apply queue, but its materials aren't approved yet." : "Approving moves the job to the apply queue.",
      "attention",
      "FileText",
    );

  if (status === "ready_to_apply") {
    if (materials === "approved") return step("apply", "Ready to apply", "Your materials are approved.", "progress", "Send");
    return step(
      "apply_without_materials",
      "Ready to apply",
      materials === "failed" ? "Generating materials failed, so there's no tailored resume." : "There's no tailored resume for this job yet.",
      "progress",
      "Send",
    );
  }

  if (status === "shortlisted") {
    if (materials === "approved") return step("queue_approved", "Add it to the apply queue", "Your materials are approved.", "info", "Send");
    return step(
      "generate",
      "Generate tailored materials",
      materials === "failed" ? "The last attempt failed. Try again." : "You get a resume, a cover letter and screening answers for this job.",
      materials === "failed" ? "danger" : "info",
      materials === "failed" ? "TriangleAlert" : "FileText",
    );
  }

  const score = finalOf(row);
  if (score === null) return step("unscored", "Not scored yet", "The daily run scores the most promising new jobs first.", "neutral", "CircleDashed");
  if (score >= ctx.shortlistThreshold) return step("undecided", "Decide on this one", "The score is in your shortlist range.", "info", "Star");
  return step("weak_match", "Not a strong match", topGap(row) || `The score is below your shortlist threshold of ${ctx.shortlistThreshold}.`, "neutral", "MinusCircle");
}
