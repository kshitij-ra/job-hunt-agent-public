/**
 * One status language for the whole dashboard:
 * every enum value that reaches the screen has a human label, one of seven tones,
 * an icon name and a short description. Enum values stay in the Sheet; this is
 * display only. `test/ui.test.ts` fails when a new enum value has no entry here.
 */
import type { ELIGIBILITY, GAP_TYPES, GOVT_STATUSES, LIVENESS, MATERIALS_STATUS, STATUSES } from "../schema";

export const TONES = ["neutral", "info", "progress", "attention", "warning", "success", "danger"] as const;
export type Tone = (typeof TONES)[number];

/** lucide-react icon names. A component maps the string to the icon, so this module stays pure. */
export type IconName =
  | "Circle" | "CircleDashed" | "Star" | "BookOpen" | "Send" | "Bot" | "MailCheck" | "Hand" | "MessagesSquare" | "Award"
  | "XCircle" | "EyeOff" | "CalendarCheck" | "CalendarX" | "CheckCircle2" | "HelpCircle" | "MinusCircle"
  | "Zap" | "Hourglass" | "Mountain" | "FileText" | "Clock" | "Loader" | "BadgeCheck" | "TriangleAlert" | "Ban";

export interface StatusMeta {
  label: string;
  tone: Tone;
  icon: IconName;
  /** A short sentence for tooltips and menus. */
  description: string;
  /** True when the UI shows nothing for this value (a live posting needs no badge). */
  quiet?: boolean;
}

export type StatusKind = "job" | "govt" | "eligibility" | "gap" | "materials" | "liveness";

type Entry = Omit<StatusMeta, "quiet"> & { quiet?: boolean };
const e = (label: string, tone: Tone, icon: IconName, description: string, quiet?: boolean): Entry => ({ label, tone, icon, description, ...(quiet ? { quiet } : {}) });

const JOB = {
  new: e("New", "neutral", "Circle", "Found and scored; not a match yet"),
  shortlisted: e("Shortlisted", "info", "Star", "A good match. Generate materials next"),
  prep_first: e("Prep first", "warning", "BookOpen", "A strong match after you learn a quick skill"),
  ready_to_apply: e("Ready to apply", "progress", "Send", "Materials approved; in the apply queue"),
  applying: e("Applying", "progress", "Bot", "The apply agent is filling the form"),
  applied: e("Applied", "progress", "MailCheck", "Submitted. Waiting to hear back"),
  needs_me: e("Needs you", "attention", "Hand", "The apply agent is stuck and needs your help"),
  interview: e("Interview", "success", "MessagesSquare", "You heard back: interview stage"),
  offer: e("Offer", "success", "Award", "You have an offer"),
  rejected: e("Rejected", "danger", "XCircle", "Closed: rejected"),
  excluded: e("Excluded", "neutral", "EyeOff", "Hidden from your lists"),
} satisfies Record<(typeof STATUSES)[number], Entry>;

// Government jobs share most statuses with jobs; these three are theirs.
const GOVT = {
  ...JOB,
  shortlisted: e("Shortlisted", "info", "Star", "A good match. Build the application kit next"),
  ready_to_apply: e("Ready to apply", "progress", "Send", "The application kit is ready; in the apply queue"),
  applying: e("Applying", "progress", "Bot", "The apply agent is filling the form"),
  exam_scheduled: e("Exam scheduled", "success", "CalendarCheck", "The exam date has been announced"),
  selected: e("Selected", "success", "Award", "You were selected"),
  missed: e("Missed deadline", "neutral", "CalendarX", "The application deadline passed without an application"),
} satisfies Record<(typeof GOVT_STATUSES)[number], Entry>;

const ELIG = {
  yes: e("Eligible", "success", "CheckCircle2", "You meet the hard requirements"),
  maybe: e("Check eligibility", "warning", "HelpCircle", "Something couldn't be verified. Check the notice yourself"),
  no: e("Not eligible", "neutral", "MinusCircle", "You don't meet a hard requirement"),
  "": e("Not read yet", "neutral", "CircleDashed", "Eligibility hasn't been checked yet"),
} satisfies Record<(typeof ELIGIBILITY)[number] | "", Entry>;

const GAP = {
  quick_learn: e("Quick to learn", "success", "Zap", "A few hours to 2 days"),
  medium: e("1–2 weeks", "warning", "Hourglass", "About one to two weeks of study"),
  hard: e("Hard gap", "danger", "Mountain", "Needs months, or real experience"),
} satisfies Record<(typeof GAP_TYPES)[number], Entry>;

const MATERIALS = {
  none: e("No materials", "neutral", "FileText", "Nothing generated for this job yet"),
  queued: e("Queued", "info", "Clock", "Waiting for a materials run"),
  generating: e("Generating", "info", "Loader", "Being written now"),
  ready: e("Ready to review", "attention", "FileText", "Generated. Review and approve"),
  approved: e("Approved", "success", "BadgeCheck", "You approved these materials"),
  failed: e("Failed", "danger", "TriangleAlert", "Generation failed. Try again"),
} satisfies Record<(typeof MATERIALS_STATUS)[number], Entry>;

const LIVE = {
  live: e("Open", "success", "Circle", "The posting still looks open", true),
  closed: e("Posting closed", "danger", "Ban", "The employer has taken this posting down"),
  unknown: e("Not checked", "neutral", "CircleDashed", "Whether the posting is still open isn't known", true),
} satisfies Record<(typeof LIVENESS)[number], Entry>;

const TABLES: Record<StatusKind, Record<string, Entry>> = { job: JOB, govt: GOVT, eligibility: ELIG, gap: GAP, materials: MATERIALS, liveness: LIVE };

/** "some_new_value" -> "Some new value": what an unmapped value looks like, so no screen shows an underscore. */
export function humanize(value: string): string {
  const s = value.replace(/[_-]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/**
 * Label, tone, icon and description for a value of one of the enums. An empty
 * job or government status means `new` (rows start without one). Unknown
 * values get a neutral, humanized label instead of the raw text.
 */
export function statusMeta(kind: StatusKind, value: string | null | undefined): StatusMeta {
  let v = (value ?? "").trim();
  if ((kind === "job" || kind === "govt") && !v) v = "new";
  if (kind === "materials" && !v) v = "none";
  if (kind === "liveness" && !v) v = "unknown";
  const hit = Object.hasOwn(TABLES[kind], v) ? TABLES[kind][v] : undefined;
  if (hit) return hit;
  return { label: humanize(v) || "Unknown", tone: "neutral", icon: "Circle", description: "" };
}
