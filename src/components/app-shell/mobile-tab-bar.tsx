"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/ui/cn";
import { isActivePath, TAB_ITEMS, type CountKey } from "@/lib/ui/nav";
import { MoreSheet } from "./more-sheet";
import { NavIcon } from "./nav-icons";

export const TAB = "press relative flex h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-caption";

/** Five 56 px items along the bottom on a phone. `badges` are server-rendered counts. */
export function MobileTabBar({ badges, sheetBadges, account }: { badges: Partial<Record<CountKey, ReactNode>>; sheetBadges: Partial<Record<CountKey, ReactNode>>; account: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-30 bg-surface pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-1px_0_var(--border)] md:hidden print:hidden">
      <ul className="flex">
        {TAB_ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={cn(TAB, active ? "text-accent-text" : "text-fg-muted")}>
                <NavIcon href={item.href} />
                <span>{item.short ?? item.label}</span>
                {item.count && badges[item.count]}
              </Link>
            </li>
          );
        })}
        <li className="min-w-0 flex-1">
          <MoreSheet badge={badges.followups} badges={sheetBadges} account={account} />
        </li>
      </ul>
    </nav>
  );
}
