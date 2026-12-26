import { CheckCircle2, CircleAlert, Hand, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import type { Tone } from "@/lib/ui/status";
import { renderIcon, type IconLike } from "./icon";

const TINT = {
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
  info: "bg-tone-info-bg text-tone-info-fg",
  progress: "bg-tone-progress-bg text-tone-progress-fg",
  attention: "bg-tone-attention-bg text-tone-attention-fg",
  warning: "bg-tone-warning-bg text-tone-warning-fg",
  success: "bg-tone-success-bg text-tone-success-fg",
  danger: "bg-tone-danger-bg text-tone-danger-fg",
} satisfies Record<Tone, string>;

const DEFAULT_ICON: Record<Tone, IconLike> = { neutral: Info, info: Info, progress: Info, attention: Hand, warning: TriangleAlert, success: CheckCircle2, danger: CircleAlert };

/**
 * A boxed note that qualifies the page ("Drive isn't configured", "The apply
 * agent needs you"). Give it `role="status"` only when it appears after an
 * action; a static note has no role.
 */
export function Callout({
  tone = "info",
  icon,
  title,
  children,
  action,
  role,
  className,
}: {
  tone?: Tone;
  icon?: IconLike | false;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: "status" | "alert";
  className?: string;
}) {
  return (
    <div role={role} className={cn("flex items-start gap-3 rounded-md p-3 text-small", TINT[tone], className)}>
      {icon !== false && <span className="mt-0.5 shrink-0">{renderIcon(icon ?? DEFAULT_ICON[tone], 16)}</span>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
