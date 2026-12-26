import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

/**
 * An on/off setting: a native checkbox drawn as a switch, so it submits exactly
 * what a checkbox does (`on`, or nothing when off) and works without JavaScript.
 * The label is part of the hit area. The off track is 3:1 against the surface,
 * and the thumb's side carries the state as well as the colour. Use it for a
 * setting; use `Checkbox` for picking rows or confirming.
 */
export function Switch({ label, hint, id, className, ...rest }: Omit<ComponentProps<"input">, "type" | "role" | "children"> & { label: ReactNode; hint?: ReactNode }) {
  const auto = useId();
  const own = id ?? auto;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={own} className="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-2.5 has-disabled:cursor-default pointer-coarse:min-h-11">
        <input
          id={own}
          type="checkbox"
          role="switch"
          aria-describedby={hint ? `${own}-hint` : undefined}
          className={cn(
            "relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-tone-neutral-solid transition-colors duration-(--dur-fast) ease-(--ease-out) checked:bg-accent disabled:cursor-default disabled:opacity-50",
            "before:absolute before:top-0.5 before:left-0.5 before:size-4 before:rounded-full before:bg-accent-fg before:transition-transform before:duration-(--dur-fast) before:ease-(--ease-out) checked:before:translate-x-4 motion-reduce:before:transition-none",
            // High-contrast mode drops backgrounds; let the browser draw its own checkbox there.
            "forced-colors:appearance-auto forced-colors:before:hidden",
          )}
          {...rest}
        />
        <span className="min-w-0 text-body font-medium wrap-break-word">{label}</span>
      </label>
      {hint && (
        <p id={`${own}-hint`} className="text-small text-fg-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}
