"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ReactElement, ReactNode } from "react";
import { BACKDROP, DIALOG_POPUP } from "./overlay";

/**
 * A modal dialog (Base UI): focus moves in and is trapped, Esc closes, focus
 * returns to the trigger, and the title and description are announced. Control it
 * with `open` / `onOpenChange`, or give it a `trigger` element and let it manage
 * itself. Put the buttons in `footer`; close from one with `<DialogClose>`.
 */
export function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
}: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <BaseDialog.Root open={open} defaultOpen={defaultOpen} onOpenChange={(o) => onOpenChange?.(o)}>
      {trigger && <BaseDialog.Trigger render={trigger} />}
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={BACKDROP} />
        <BaseDialog.Popup className={DIALOG_POPUP}>
          <div>
            <BaseDialog.Title className="text-title wrap-break-word">{title}</BaseDialog.Title>
            {description && <BaseDialog.Description className="mt-1 text-body text-fg-muted">{description}</BaseDialog.Description>}
          </div>
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** Closes the dialog it sits in. `render` is the button to close with (a `<Button>` or `<button>`). */
export function DialogClose({ render, children }: { render: ReactElement; children?: ReactNode }) {
  return <BaseDialog.Close render={render}>{children}</BaseDialog.Close>;
}
