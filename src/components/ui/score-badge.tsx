import { PenLine } from "lucide-react";
import { cn } from "@/lib/ui/cn";
import { SCORE_BAND_TONE, scoreBand, scoreLabel, type Thresholds } from "@/lib/ui/bands";
import type { Tone } from "@/lib/ui/status";

const TINT = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
  success: "bg-tone-success-bg text-tone-success-fg",
} as Partial<Record<Tone, string>>;

/**
 * A score pill. The band comes from the pipeline's own thresholds (apply and
 * shortlist), so the colour means what the daily run did with the job. A tint
 * with tone text, never a solid fill (A-20). Your own score shows a pen icon and
 * names the AI's number in its tooltip and accessible name.
 *
 * The pill isn't interactive, so the hint is a native `title` rather than a
 * Tooltip (which would put a tab stop on every row).
 */
export function ScoreBadge({ score, override, thresholds }: { score: number | null | undefined; override?: { ai: number | null }; thresholds: Thresholds }) {
  const band = scoreBand(score, thresholds);
  const name = scoreLabel(score, thresholds, override);
  if (band === "unscored") {
    return (
      <span role="img" aria-label={name} className="inline-flex h-5 min-w-7 items-center justify-center rounded-sm px-1.5 text-caption text-fg-subtle ring-1 ring-inset ring-border-strong">
        —
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      title={override ? `Your score. ${override.ai === null ? "Not scored by the AI." : `AI scored ${override.ai}.`}` : undefined}
      className={cn("inline-flex h-5 min-w-7 items-center justify-center gap-0.5 rounded-sm px-1.5 text-caption font-semibold tabular-nums", TINT[SCORE_BAND_TONE[band]])}
    >
      {override && <PenLine size={12} strokeWidth={1.75} aria-hidden="true" />}
      {score}
    </span>
  );
}
