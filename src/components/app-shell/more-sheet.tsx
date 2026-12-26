"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Ellipsis, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { BACKDROP } from "@/components/ui/overlay";
import { cn } from "@/lib/ui/cn";
import { isActivePath, MORE_ITEMS, type CountKey } from "@/lib/ui/nav";
import { NavIcon } from "./nav-icons";
import { ThemeToggle } from "./theme-toggle";

/** A bottom sheet with the drawer curve; under reduced motion it only fades. */
const SHEET =
  "fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] space-y-3 overflow-y-auto overscroll-contain rounded-t-lg bg-surface p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] text-fg shadow-overlay transition-[translate,opacity] duration-(--dur-sheet) ease-(--ease-drawer) data-[ending-style]:translate-y-full data-[ending-style]:duration-(--dur-base) data-[starting-style]:translate-y-full motion-reduce:duration-(--dur-fast) motion-reduce:data-[ending-style]:translate-y-0 motion-reduce:data-[ending-style]:opacity-0 motion-reduce:data-[starting-style]:translate-y-0 motion-reduce:data-[starting-style]:opacity-0";

/** The tab bar's "More": the rest of the pages, the theme and sign-out. */
export function MoreSheet({ badge, badges, account }: { /** Over the tab itself. */ badge: ReactNode; badges: Partial<Record<CountKey, ReactNode>>; account: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const inside = MORE_ITEMS.some((i) => isActivePath(pathname, i.href));

  useEffect(() => setOpen(false), [pathname]);
  // Turning a phone or widening the window past the tab bar mustn't strand the sheet over the desktop layout.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 48rem)");
    const onChange = () => wide.matches && setOpen(false);
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => setOpen(o)}>
      <Dialog.Trigger
        data-js-only
        className={cn("press relative flex h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-caption", inside ? "text-accent-text" : "text-fg-muted")}
      >
        <Ellipsis size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>More</span>
        {badge}
      </Dialog.Trigger>
      {/* Without JavaScript the sheet can't open: a <details> holds the same links. */}
      <noscript>
        <details>
          <summary className="flex h-14 cursor-pointer list-none items-center justify-center text-caption text-fg-muted">More</summary>
          <ul className="absolute right-0 bottom-full w-56 bg-surface p-2 shadow-raised">
            {MORE_ITEMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="flex h-11 items-center px-2 text-body">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      </noscript>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup className={SHEET}>
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="px-2 text-heading">More</Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" iconOnly icon={<X />} aria-label="Close" />} />
          </div>
          <ul>
            {MORE_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn("press relative flex h-12 items-center gap-3 rounded-md px-2 text-body font-medium", active ? "bg-accent-subtle text-accent-text" : "hover:bg-surface-2")}
                  >
                    <NavIcon href={item.href} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.count && badges[item.count]}
                  </Link>
                </li>
              );
            })}
          </ul>
          <ThemeToggle variant="labelled" />
          {account}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
