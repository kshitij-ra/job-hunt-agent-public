import {
  Ban, BadgeCheck, BookOpen, Bot, CalendarCheck, CalendarX, CheckCircle2, Circle, CircleDashed, Clock, EyeOff, FileText, Hand, HelpCircle, Hourglass, Loader,
  MailCheck, MessagesSquare, MinusCircle, Mountain, Send, Star, TriangleAlert, XCircle, Zap, Award, type LucideIcon,
} from "lucide-react";
import { cloneElement, createElement, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import type { IconName } from "@/lib/ui/status";

/**
 * An icon is either a lucide component (`Plus`) or an element (`<Plus />`).
 * Server components can pass either to other server components; across a
 * client boundary (SubmitButton, ConfirmSubmit, Menu...) only the element form
 * survives, because a component function can't be serialized.
 */
export type IconLike = LucideIcon | ReactElement;

type IconProps = { size?: number; strokeWidth?: number; className?: string; "aria-hidden"?: boolean };

/** Renders a decorative icon at the design size (16 px in buttons, 14 px in badges; stroke 1.75). */
export function renderIcon(icon: IconLike | null | undefined, size = 16, className?: string): ReactNode {
  if (!icon) return null;
  const base: IconProps = { size, strokeWidth: 1.75, "aria-hidden": true, className };
  if (isValidElement(icon)) return cloneElement(icon as ReactElement<IconProps>, { ...base, ...(icon.props as IconProps) });
  // An element from a server page can arrive as a lazy reference (its chunk hasn't loaded, or it was deduplicated).
  // It isn't an element yet, so it can't be cloned: render it as a child, and size it from outside.
  if ((icon as { $$typeof?: symbol }).$$typeof === LAZY)
    return createElement("span", { "aria-hidden": true, className: cn("inline-flex shrink-0 [&>svg]:size-(--icon) [&>svg]:stroke-[1.75]", className), style: { "--icon": `${size}px` } as CSSProperties }, icon as unknown as ReactNode);
  return createElement(icon as LucideIcon, base);
}

const LAZY = Symbol.for("react.lazy");

/** The lucide icons `src/lib/ui/status.ts` names. Imported one by one so the bundle only carries these. */
const ICONS: Record<IconName, LucideIcon> = {
  Circle, CircleDashed, Star, BookOpen, Send, Bot, MailCheck, Hand, MessagesSquare, Award, XCircle, EyeOff, CalendarCheck, CalendarX, CheckCircle2, HelpCircle,
  MinusCircle, Zap, Hourglass, Mountain, FileText, Clock, Loader, BadgeCheck, TriangleAlert, Ban,
};

/** An icon from a status-map name. */
export function StatusIcon({ name, size = 14, className }: { name: IconName; size?: number; className?: string }) {
  return renderIcon(ICONS[name] ?? Circle, size, className);
}
