"use client";

import { Popover as BasePopover } from "@base-ui/react/popover";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { ANCHORED_POPUP } from "./overlay";

/**
 * A popover (Base UI) opened by `trigger` (a button element): a panel of
 * controls or detail that isn't worth a page. Esc closes it, and focus returns
 * to the trigger.
 *
 * `intoForm` renders the panel inside the trigger's `<form>` and keeps it
 * mounted while closed, so its fields still belong to that form (a GET filter
 * form submits them whether or not the panel is open). That needs JavaScript;
 * give no-JS users the same fields another way (FilterBar does, in a `<noscript>`).
 */
export function Popover({
  trigger,
  title,
  children,
  align = "start",
  side = "bottom",
  intoForm,
  className,
}: {
  trigger: ReactElement;
  title?: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  intoForm?: boolean;
  /** Layout only: the panel's width. */
  className?: string;
}) {
  const anchor = useRef<HTMLElement>(null);
  const [form, setForm] = useState<HTMLElement | null>(null);
  const [ready, setReady] = useState(!intoForm);
  useEffect(() => {
    if (!intoForm) return;
    setForm(anchor.current?.closest("form") ?? null);
    setReady(true);
  }, [intoForm]);

  return (
    <BasePopover.Root>
      <BasePopover.Trigger ref={anchor as React.Ref<HTMLButtonElement>} render={trigger} />
      {ready && (
        <BasePopover.Portal container={form} keepMounted={intoForm}>
          <BasePopover.Positioner side={side} align={align} sideOffset={6} className="z-50">
            <BasePopover.Popup className={cn(ANCHORED_POPUP, "w-80 max-w-[calc(100vw-2rem)] p-4", className)}>
              {title && <BasePopover.Title className="mb-3 text-heading">{title}</BasePopover.Title>}
              {children}
            </BasePopover.Popup>
          </BasePopover.Positioner>
        </BasePopover.Portal>
      )}
    </BasePopover.Root>
  );
}
