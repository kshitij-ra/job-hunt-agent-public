"use client";

import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { cn } from "@/lib/ui/cn";
import { Kbd } from "./kbd";

/**
 * A search box for a list's GET form (Enter submits). The input is plain HTML
 * and works without JavaScript; JavaScript adds the clear button and the `/`
 * shortcut (focus the box unless you're typing somewhere else).
 */
export function SearchInput({
  name = "q",
  label = "Search",
  defaultValue = "",
  shortcut = true,
  className,
  ...rest
}: Omit<ComponentProps<"input">, "type" | "value" | "defaultValue" | "onChange"> & { label?: string; defaultValue?: string; shortcut?: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.matches("input, textarea, select") || el.isContentEditable)) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut]);

  return (
    <div className={cn("relative", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search size={16} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-subtle" />
      <input
        ref={input}
        id={id}
        name={name}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={`${label}…`}
        defaultValue={defaultValue}
        onChange={(e) => setValue(e.currentTarget.value)}
        className="h-8 w-full rounded-sm border border-border-strong bg-surface pr-8 pl-8 text-body text-ellipsis text-fg placeholder:text-fg-subtle pointer-coarse:h-10"
        {...rest}
      />
      {ready && value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setValue("");
            if (input.current) input.current.value = "";
            input.current?.focus();
          }}
          className="press absolute top-1/2 right-1 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-fg-subtle hover:bg-surface-2 hover:text-fg pointer-coarse:size-9"
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : shortcut ? (
        <Kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 pointer-fine:inline-flex">/</Kbd>
      ) : null}
    </div>
  );
}
