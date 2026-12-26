"use client";

import type { ReactElement } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/ui/cn";
import { buttonVariants, type ButtonProps } from "./button";
import { renderIcon } from "./icon";
import { Spinner } from "./spinner";

/** `icon` is an element (`<FileText />`), not a component: this is a client component, and a component can't cross from a server page. */
export type SubmitButtonProps = Omit<ButtonProps, "iconOnly" | "type" | "aria-label" | "icon"> & { pendingLabel?: string; "aria-label"?: string; icon?: ReactElement };

/**
 * A submit button that knows when its form is pending: it disables itself,
 * sets `aria-busy`, and crossfades the label to a spinner and `pendingLabel`.
 * The idle and pending labels share one grid cell, so the button is as wide as
 * the longer of the two and nothing shifts. (The form must use a server
 * action or `action=` function for `useFormStatus` to report; a plain GET
 * form leaves the page, so there's nothing to show.)
 */
export function SubmitButton({ pendingLabel = "Saving…", variant, size, icon, className, children, disabled, ...rest }: SubmitButtonProps) {
  const { pending: busy, data } = useFormStatus();
  // In a form with several submit buttons, only the one that was pressed shows its pending label; the rest are just disabled.
  const pending = busy && (!rest.name || data?.get(rest.name) === rest.value);
  const fade = "col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 transition-[opacity,filter] duration-(--dur-fast) ease-in-out";
  const gone = "opacity-0 blur-[2px]";
  return (
    <button
      type="submit"
      className={cn(buttonVariants({ variant, size }), "aria-busy:disabled:cursor-progress aria-busy:disabled:opacity-100", className)}
      disabled={busy || disabled}
      aria-busy={pending || undefined}
      {...rest}
    >
      <span className="grid">
        <span className={cn(fade, pending && gone)} aria-hidden={pending || undefined}>
          {renderIcon(icon)}
          {children}
        </span>
        <span className={cn(fade, !pending && gone)} aria-hidden={!pending || undefined}>
          <Spinner />
          {pendingLabel}
        </span>
      </span>
    </button>
  );
}
