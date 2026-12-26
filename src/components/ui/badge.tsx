import type { ComponentProps } from "react";
import { cn } from "@/lib/ui/cn";
import { statusMeta, type Tone } from "@/lib/ui/status";
import { renderIcon, StatusIcon, type IconLike } from "./icon";

// Complete class names, so Tailwind can see them. One map per look.
const TINT = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
  progress: "bg-tone-progress-bg text-tone-progress-fg",
  attention: "bg-tone-attention-bg text-tone-attention-fg",
  warning: "bg-tone-warning-bg text-tone-warning-fg",
  success: "bg-tone-success-bg text-tone-success-fg",
  danger: "bg-tone-danger-bg text-tone-danger-fg",
} satisfies Record<Tone, string>;

const OUTLINE = {
  neutral: "text-tone-neutral-fg ring-1 ring-inset ring-tone-neutral-solid",
  info: "text-tone-info-fg ring-1 ring-inset ring-tone-info-solid",
  progress: "text-tone-progress-fg ring-1 ring-inset ring-tone-progress-solid",
  attention: "text-tone-attention-fg ring-1 ring-inset ring-tone-attention-solid",
  warning: "text-tone-warning-fg ring-1 ring-inset ring-tone-warning-solid",
  success: "text-tone-success-fg ring-1 ring-inset ring-tone-success-solid",
  danger: "text-tone-danger-fg ring-1 ring-inset ring-tone-danger-solid",
} satisfies Record<Tone, string>;

const DOT = {
  neutral: "bg-tone-neutral-solid",
  info: "bg-tone-info-solid",
  progress: "bg-tone-progress-solid",
  attention: "bg-tone-attention-solid",
  warning: "bg-tone-warning-solid",
  success: "bg-tone-success-solid",
  danger: "bg-tone-danger-solid",
} satisfies Record<Tone, string>;

export interface BadgeProps extends ComponentProps<"span"> {
  tone?: Tone;
  icon?: IconLike;
  variant?: "tint" | "outline" | "dot";
  size?: "sm" | "md";
  /** Quieter text for things that are out of the way (an excluded job). */
  muted?: boolean;
}

/**
 * A label with a tone. It never truncates: labels
 * are kept short instead. Colour never carries the meaning alone; the text does.
 */
export function Badge({ tone = "neutral", icon, variant = "tint", size = "md", muted, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-sm text-caption whitespace-nowrap",
        size === "md" ? "h-5 px-1.5" : "h-4.5 px-1",
        variant === "tint" && TINT[tone],
        variant === "outline" && OUTLINE[tone],
        variant === "dot" && "text-fg",
        muted && variant === "tint" && "text-fg-muted",
        className,
      )}
      {...rest}
    >
      {variant === "dot" && <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />}
      {renderIcon(icon, 14)}
      {children}
    </span>
  );
}

/** A job or government status, from the one status map (src/lib/ui/status.ts). `kind="govt"` also knows the government-only statuses. */
export function StatusBadge({ status, kind = "job", variant }: { status: string | null | undefined; kind?: "job" | "govt"; variant?: BadgeProps["variant"] }) {
  const m = statusMeta(kind, status);
  return (
    <Badge tone={m.tone} variant={variant} muted={status === "excluded"}>
      <StatusIcon name={m.icon} />
      {m.label}
    </Badge>
  );
}

/** Eligibility for a government notice. Empty means the notice hasn't been read yet. */
export function EligibilityBadge({ value }: { value: string | null | undefined }) {
  const m = statusMeta("eligibility", value);
  return (
    <Badge tone={m.tone} variant={value ? "tint" : "outline"}>
      <StatusIcon name={m.icon} />
      {m.label}
    </Badge>
  );
}

/** How hard a skill gap is to close. */
export function GapBadge({ type }: { type: string | null | undefined }) {
  const m = statusMeta("gap", type);
  return (
    <Badge tone={m.tone} variant="outline">
      <StatusIcon name={m.icon} />
      {m.label}
    </Badge>
  );
}

/** Where a job's tailored materials are. A badge never spins: queued and generating show a still icon. */
export function MaterialsBadge({ status }: { status: string | null | undefined }) {
  const m = statusMeta("materials", status);
  return (
    <Badge tone={m.tone}>
      <StatusIcon name={m.icon} />
      {m.label}
    </Badge>
  );
}

/** Shows only when something is wrong with the posting (closed); a live or unchecked posting needs no badge. */
export function LivenessBadge({ value }: { value: string | null | undefined }) {
  const m = statusMeta("liveness", value);
  if (m.quiet) return null;
  return (
    <Badge tone={m.tone}>
      <StatusIcon name={m.icon} />
      {m.label}
    </Badge>
  );
}
