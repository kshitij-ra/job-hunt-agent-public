"use client";

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ComponentProps, ReactElement, ReactNode } from "react";

/**
 * Mount once (providers.tsx): the first tooltip waits 400 ms, and the ones
 * opened right after it appear at once.
 */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <BaseTooltip.Provider delay={400} closeDelay={0}>
      {children}
    </BaseTooltip.Provider>
  );
}

/**
 * A tooltip for a button or link (`children` is the element to wrap). Never the
 * only way to get information: touch screens don't open it, so the same text
 * must also be a label, a visible line, or on the page the control leads to.
 */
export function Tooltip({ label, children, side = "top", ...rest }: { label: ReactNode; children: ReactElement; side?: "top" | "bottom" | "left" | "right" } & Omit<ComponentProps<typeof BaseTooltip.Trigger>, "render" | "children">) {
  // `rest` is what another Base UI trigger (a Menu or Popover trigger wrapping this) merges in; it belongs on the real button.
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} {...rest} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-50">
          <BaseTooltip.Popup className="max-w-70 origin-(--transform-origin) rounded-md bg-fg px-2 py-1 text-small text-bg shadow-raised transition-[opacity,scale] duration-(--dur-fast) ease-(--ease-out) data-[ending-style]:scale-[0.96] data-[ending-style]:opacity-0 data-[ending-style]:duration-100 data-[instant]:transition-none data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100">
            {label}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
