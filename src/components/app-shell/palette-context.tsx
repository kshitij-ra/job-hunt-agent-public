"use client";

import { Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { CommandPalette } from "./command-palette";

const OpenPalette = createContext<() => void>(() => {});

/** Holds the palette's open state, its keyboard shortcuts, and the palette itself (mounted once). */
export function PaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    // On window, so it runs after a list's own `/` handler on document and can see defaultPrevented.
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key !== "/" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.matches("input, textarea, select") || el.isContentEditable)) return;
      // `/` belongs to a list's search box, and to nothing while an overlay is up.
      if (document.querySelector('input[enterkeyhint="search"], input[type="search"], input[name="q"], [role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <OpenPalette.Provider value={() => setOpen(true)}>
      {children}
      <CommandPalette open={open} onOpenChange={setOpen} />
    </OpenPalette.Provider>
  );
}

/** Opens the palette: a field-like row in the sidebar, an icon button in the top bar. */
export function SearchButton({ variant }: { variant: "sidebar" | "bar" }) {
  const show = useContext(OpenPalette);
  if (variant === "bar") return <Button variant="ghost" size="lg" iconOnly icon={<Search />} aria-label="Search" data-js-only onClick={show} />;
  return (
    <button
      type="button"
      data-js-only
      onClick={show}
      aria-keyshortcuts="Control+K Meta+K"
      title="Search (Ctrl K)"
      className="press flex h-9 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-md bg-surface px-2.5 text-body text-fg-muted shadow-card hover:bg-surface-2 max-lg:justify-center max-lg:px-0 pointer-coarse:h-11"
    >
      <Search size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 text-left max-lg:sr-only">Search</span>
      <Kbd mod className="max-lg:hidden">
        K
      </Kbd>
    </button>
  );
}
