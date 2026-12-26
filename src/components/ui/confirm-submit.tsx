"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useId, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { buttonVariants } from "./button";
import { Textarea } from "./field";
import { renderIcon } from "./icon";
import { BACKDROP, DIALOG_POPUP } from "./overlay";

/**
 * A submit button that asks first (Base UI AlertDialog) for changes that are
 * hard to undo. Focus starts on the cancel button, Esc cancels, and confirming
 * submits the enclosing form with this button as the submitter, so its `name`,
 * `value` and `formAction` still apply. The dialog renders inside the form, so
 * the optional `reason` field is submitted with it.
 *
 * Without JavaScript the button is an ordinary submit button and the server
 * action runs at once; the action must validate on its own.
 */
export function ConfirmSubmit({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  reason,
  variant,
  size,
  icon,
  className,
  children,
  ...submitAttrs
}: {
  title: string;
  /** The consequence, with counts: "14 jobs will be marked excluded." */
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
  /** A text box inside the dialog, submitted with the form under `name`. */
  reason?: { name: string; label: string; required?: boolean; placeholder?: string };
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: ReactElement;
} & Omit<ComponentProps<"button">, "type" | "onClick" | "title">) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const blocked = !!reason?.required && !why.trim();

  return (
    <>
      <button
        ref={trigger}
        type="submit"
        className={cn(buttonVariants({ variant: variant ?? (tone === "danger" ? "danger" : "secondary"), size }), className)}
        onClick={(e) => {
          e.preventDefault();
          setContainer(trigger.current?.form ?? null);
          setOpen(true);
        }}
        {...submitAttrs}
      >
        {renderIcon(icon)}
        {children}
      </button>
      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal container={container}>
          <AlertDialog.Backdrop className={BACKDROP} />
          <AlertDialog.Popup className={DIALOG_POPUP} initialFocus={cancel} finalFocus={trigger}>
            <div>
              <AlertDialog.Title className="text-title wrap-break-word">{title}</AlertDialog.Title>
              <AlertDialog.Description className="mt-1 text-body text-fg-muted">{description}</AlertDialog.Description>
            </div>
            {reason && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={reasonId} className="text-caption text-fg-muted">
                  {reason.label}
                </label>
                <Textarea id={reasonId} name={reason.name} placeholder={reason.placeholder} required={reason.required} value={why} onChange={(e) => setWhy(e.currentTarget.value)} />
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <AlertDialog.Close ref={cancel} className={buttonVariants({ variant: "secondary" })}>
                {cancelLabel}
              </AlertDialog.Close>
              <button
                type="button"
                disabled={blocked}
                className={cn(
                  buttonVariants({ variant: "primary" }),
                  // The one place a solid danger fill is allowed. The tone's text and tint swapped: 7:1 or better in both themes.
                  tone === "danger" && "bg-tone-danger-fg text-tone-danger-bg hover:bg-tone-danger-fg/90",
                )}
                onClick={() => {
                  setOpen(false);
                  const t = trigger.current;
                  t?.form?.requestSubmit(t);
                }}
              >
                {confirmLabel}
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
