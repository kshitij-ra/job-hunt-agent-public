import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { renderIcon, type IconLike } from "./icon";

/**
 * Nothing here yet: what this is, why it's empty, how to start. One or two sentences in `children`, and one action at most.
 */
export function EmptyState({ icon, title, children, action, className }: { icon?: IconLike; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 p-8 text-center", className)}>
      {icon && <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-fg-muted">{renderIcon(icon, 20)}</span>}
      <p className="text-heading">{title}</p>
      {children && <p className="max-w-prose text-body text-fg-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
