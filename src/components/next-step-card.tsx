import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import type { Tone } from "@/lib/ui/status";
import { renderIcon, type IconLike } from "./ui/icon";

const TONE = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
  progress: "bg-tone-progress-bg text-tone-progress-fg",
  attention: "bg-tone-attention-bg text-tone-attention-fg",
  warning: "bg-tone-warning-bg text-tone-warning-fg",
  success: "bg-tone-success-bg text-tone-success-fg",
  danger: "bg-tone-danger-bg text-tone-danger-fg",
} satisfies Record<Tone, string>;

/**
 * "What do I do with this job?" as one card: an icon, a title, a sentence and at
 * most two or three actions (`children`). What it says comes from the pure
 * `nextStep` / `govtNextStep`; this only draws it. Used on job and notice pages.
 */
export function NextStepCard({ title, body, tone = "info", icon = ArrowRight, children }: { title: string; body?: ReactNode; tone?: Tone; icon?: IconLike; children?: ReactNode }) {
  return (
    <section aria-label="Next step" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-surface p-4 shadow-card md:p-5">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-md", TONE[tone])}>{renderIcon(icon, 18)}</span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-caption text-fg-muted">Next step</p>
        <h2 className="text-heading wrap-break-word">{title}</h2>
        {body && <div className="mt-0.5 text-body text-fg-muted wrap-break-word">{body}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{children}</div>}
    </section>
  );
}
