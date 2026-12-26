"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { Button } from "./button";
import { Checkbox } from "./field";

interface SelectionState {
  count: number;
  total: number;
  /** `data-group` of the checked boxes (a company), each with its `data-group-count`. */
  groups: Record<string, number>;
  selectAll: (checked: boolean) => void;
  clear: () => void;
}

const Ctx = createContext<SelectionState | null>(null);

/** The current selection, for client components inside a `SelectionProvider`. */
export function useSelection(): SelectionState {
  const s = useContext(Ctx);
  if (!s) throw new Error("SelectAll and SelectionBar must be inside a SelectionProvider");
  return s;
}

/** The row checkboxes that count: `ids` inputs that are actually on screen (a list renders both a table and cards; one is `display: none`). */
function rowBoxes(root: HTMLElement | null): HTMLInputElement[] {
  return root ? [...root.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="ids"]')] : [];
}
const shown = (el: HTMLElement) => el.getClientRects().length > 0;

/**
 * Wraps a bulk-action form and counts its checked `ids` checkboxes. It listens
 * for `change` on the wrapper (event delegation), so rows keep no state of their
 * own. Only the rendering that is on screen counts: a checked box in the hidden
 * rendering is cleared, so it can't be submitted without being seen.
 */
export function SelectionProvider({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState<Pick<SelectionState, "count" | "total" | "groups">>({ count: 0, total: 0, groups: {} });

  const recount = useCallback(() => {
    const boxes = rowBoxes(root.current);
    let count = 0;
    let total = 0;
    const groups: Record<string, number> = {};
    for (const b of boxes) {
      if (!shown(b)) {
        b.checked = false;
        continue;
      }
      total++;
      if (!b.checked) continue;
      count++;
      if (b.dataset.group) groups[b.dataset.group] = Number(b.dataset.groupCount ?? 1);
    }
    setCounts((c) => (c.count === count && c.total === total && JSON.stringify(c.groups) === JSON.stringify(groups) ? c : { count, total, groups }));
  }, []);

  // After every render: a filter, a sort or a finished action changes the rows without a `change` event. (An unchanged count sets no state.)
  useEffect(recount);

  useEffect(() => {
    // React resets the form once its action finishes, and `reset` fires before the boxes clear.
    const afterReset = () => setTimeout(recount);
    window.addEventListener("resize", recount);
    window.addEventListener("pageshow", recount); // the browser restored checked boxes from its back-forward cache
    document.addEventListener("reset", afterReset);
    return () => {
      window.removeEventListener("resize", recount);
      window.removeEventListener("pageshow", recount);
      document.removeEventListener("reset", afterReset);
    };
  }, [recount]);

  const value = useMemo<SelectionState>(
    () => ({
      ...counts,
      selectAll: (checked) => {
        for (const b of rowBoxes(root.current)) if (shown(b)) b.checked = checked;
        recount();
      },
      clear: () => {
        for (const b of rowBoxes(root.current)) b.checked = false;
        recount();
      },
    }),
    [counts, recount],
  );

  return (
    <Ctx.Provider value={value}>
      <div ref={root} className={cn("contents", className)} onChange={(e) => (e.target as HTMLInputElement).name === "ids" && recount()}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

/** The header checkbox: checks or clears the rows on screen, and shows a dash when only some are checked. `showLabel` is for above a list of cards. */
export function SelectAll({ label = "Select all rows", showLabel = false }: { label?: string; showLabel?: boolean }) {
  const { count, total, selectAll } = useSelection();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = count > 0 && count < total;
  }, [count, total]);
  return <Checkbox ref={box} label={label} labelHidden={!showLabel} checked={total > 0 && count === total} onChange={(e) => selectAll(e.currentTarget.checked)} />;
}

/**
 * The bar that appears at the bottom of the screen once a row is checked: the
 * count, the actions (`children`) and "Clear". It stays mounted and fades, so it
 * can leave as smoothly as it arrives; while hidden it is `inert`. The count is
 * announced politely from a separate live region. `fallback` is what people
 * without JavaScript get instead (the old select and button). On a phone the
 * actions are one row that scrolls sideways, so the bar never covers the list.
 */
export function SelectionBar({ children, fallback }: { children?: ReactNode; fallback?: ReactNode }) {
  const { count, clear } = useSelection();
  const open = count > 0;
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {open ? `${count} selected` : ""}
      </div>
      {fallback && <noscript>{fallback}</noscript>}
      <div
        inert={!open}
        data-open={open}
        className="invisible sticky bottom-[calc(1rem+var(--tab-bar-height,0px))] z-30 mt-4 flex translate-y-2 flex-wrap items-center gap-2 rounded-lg bg-surface p-2 opacity-0 shadow-raised transition-[opacity,translate,visibility] duration-(--dur-fast) ease-(--ease-out) data-[open=true]:visible data-[open=true]:translate-y-0 data-[open=true]:opacity-100 data-[open=true]:duration-(--dur-base) motion-reduce:translate-y-0"
      >
        <span aria-hidden="true" className="px-2 text-body font-medium tabular-nums">
          {count} selected
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 max-md:order-1 max-md:basis-full max-md:flex-nowrap max-md:overflow-x-auto max-md:overscroll-x-contain max-md:py-1 max-md:pr-4 max-md:pl-1 max-md:[mask-image:linear-gradient(to_left,transparent,black_1rem)]">{children}</div>
        <Button variant="ghost" size="sm" className="max-md:ml-auto" onClick={clear}>
          Clear
        </Button>
      </div>
    </>
  );
}
