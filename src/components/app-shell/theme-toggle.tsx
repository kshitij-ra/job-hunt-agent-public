"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useId, useSyncExternalStore } from "react";
import { cn } from "@/lib/ui/cn";

const OPTIONS = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

const noop = () => () => {};

/**
 * System / Light / Dark as three radios styled as segments. `compact` shows
 * icons (stacked on the icon rail); `labelled` shows the words too.
 */
export function ThemeToggle({ variant = "compact" }: { variant?: "compact" | "labelled" }) {
  const { theme, setTheme } = useTheme();
  // The chosen theme is only known in the browser; nothing is checked in the server's HTML.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const name = useId();
  return (
    <fieldset data-js-only className="min-w-0">
      <legend className="sr-only">Theme</legend>
      <div className={cn("flex gap-0.5 rounded-md bg-surface-2 p-0.5", variant === "compact" && "md:max-lg:flex-col")}>
        {OPTIONS.map(({ value, label, Icon }) => (
          <label key={value} className="flex-1" title={variant === "compact" ? `${label} theme` : undefined}>
            <input type="radio" name={name} value={value} checked={mounted && theme === value} onChange={() => setTheme(value)} className="peer sr-only" />
            <span className="press flex h-7 cursor-pointer select-none items-center justify-center gap-1.5 rounded-sm text-small text-fg-muted peer-checked:bg-surface peer-checked:text-fg peer-checked:shadow-card peer-focus-visible:outline-2 peer-focus-visible:outline-ring hover:text-fg pointer-coarse:h-11">
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
              <span className={cn(variant === "compact" && "sr-only")}>{label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
