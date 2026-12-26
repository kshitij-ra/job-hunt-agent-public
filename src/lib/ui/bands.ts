/**
 * Score bands and deadline urgency.
 * Pure: the bands follow the pipeline's own thresholds, so a colour means what
 * the daily run did with the job.
 */
import { daysLeftLabel } from "./format";
import type { Tone } from "./status";

export interface Thresholds {
  /** `scoring.apply_threshold` */
  apply: number;
  /** `scoring.shortlist_threshold` */
  shortlist: number;
}

export type ScoreBand = "apply" | "shortlist" | "below" | "unscored";

export const SCORE_BAND_TONE: Record<ScoreBand, Tone> = { apply: "success", shortlist: "info", below: "neutral", unscored: "neutral" };

export function scoreBand(score: number | null | undefined, t: Thresholds): ScoreBand {
  if (score === null || score === undefined || !Number.isFinite(score)) return "unscored";
  if (score >= t.apply) return "apply";
  if (score >= t.shortlist) return "shortlist";
  return "below";
}

/**
 * The accessible name of a score pill: "Score 82, above your apply threshold".
 * A score you set yourself says so and keeps the AI's number.
 */
export function scoreLabel(score: number | null | undefined, t: Thresholds, override?: { ai: number | null }): string {
  const band = scoreBand(score, t);
  if (band === "unscored") return "Not scored yet";
  const where = band === "apply" ? "above your apply threshold" : band === "shortlist" ? "shortlist range" : "below shortlist";
  if (override) return `Your score ${score}, ${where}. ${override.ai === null ? "Not scored by the AI." : `AI scored ${override.ai}.`}`;
  return `Score ${score}, ${where}`;
}

export type DeadlineKind = "none" | "past" | "urgent" | "soon" | "later";

/** `days` is whole days to the closing date (negative once it has passed). */
export function deadlineKind(days: number | null | undefined): DeadlineKind {
  if (days === null || days === undefined || !Number.isFinite(days)) return "none";
  if (days < 0) return "past";
  if (days <= 3) return "urgent";
  if (days <= 7) return "soon";
  return "later";
}

/** The deadline sentence: "Closes in 2 days", "Closes today", "Closed 3 days ago", "No closing date". */
export function deadlineText(days: number | null | undefined): string {
  return deadlineKind(days) === "none" ? "No closing date" : daysLeftLabel(days as number);
}
