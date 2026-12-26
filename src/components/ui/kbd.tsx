"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";

const subscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/**
 * A keyboard key. With `mod`, it reads "⌘K" on Apple devices and "Ctrl K"
 * elsewhere; the server renders "Ctrl K" (that is why this is a client component).
 */
export function Kbd({ children, mod, className }: { children: ReactNode; mod?: boolean; className?: string }) {
  const apple = useSyncExternalStore(subscribe, isApple, () => false);
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-surface-2 px-1 font-sans text-caption text-fg-muted shadow-card", className)}>
      {mod ? (apple ? "⌘" : "Ctrl ") : null}
      {children}
    </kbd>
  );
}
