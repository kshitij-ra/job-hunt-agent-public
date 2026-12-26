import { CircleAlert } from "lucide-react";
import { cloneElement, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

/** Shared look of Input, Select and Textarea. Native controls, so they work without JavaScript. */
const CONTROL =
  "w-full rounded-sm border border-border-strong bg-surface text-body text-fg placeholder:text-fg-disabled disabled:cursor-default disabled:opacity-50 aria-[invalid=true]:border-tone-danger-solid";

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cn(CONTROL, "h-8 px-2.5 pointer-coarse:h-10", className)} {...rest} />;
}

/** A native `<select>`: it works without JavaScript and gives the phone its own picker. */
export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select className={cn(CONTROL, "h-8 px-2 pointer-coarse:h-10", className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cn(CONTROL, "min-h-20 px-2.5 py-1.5", className)} {...rest} />;
}

/**
 * A native checkbox. The wrapping `<label>` is the hit area (40 px square when
 * the label is hidden, as in a table row), so the box itself can stay 16 px.
 */
export function Checkbox({ label, labelHidden, className, ...rest }: Omit<ComponentProps<"input">, "type" | "children"> & { label: string; labelHidden?: boolean }) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2", labelHidden ? "size-10 justify-center" : "min-h-8 pointer-coarse:min-h-11", className)}>
      <input type="checkbox" className="size-4 shrink-0 cursor-pointer accent-accent" {...rest} />
      <span className={labelHidden ? "sr-only" : "text-body"}>{label}</span>
    </label>
  );
}

type Injected = { id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean };

/**
 * One control with its label, hint and error. The control (`children`, one
 * element) gets `id`, `aria-describedby` and `aria-invalid`; an error replaces
 * the hint. Placeholders are examples, never labels.
 */
export function Field({
  label,
  labelHidden,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string;
  children: ReactElement;
  className?: string;
}) {
  const auto = useId();
  const own = isValidElement(children) ? (children.props as Injected).id : undefined;
  const id = own ?? auto;
  const noteId = `${id}-note`;
  const note = error || hint;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Injected>, { id, "aria-describedby": note ? noteId : undefined, ...(error ? { "aria-invalid": true } : {}) })
    : children;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={labelHidden ? "sr-only" : "text-caption text-fg-muted"}>
        {label}
      </label>
      {control}
      {error ? (
        <p id={noteId} className="flex items-start gap-1 text-small text-danger-text">
          <CircleAlert size={14} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p id={noteId} className="text-small text-fg-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
