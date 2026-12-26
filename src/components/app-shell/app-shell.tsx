import { Suspense, type ReactNode } from "react";
import { MORE_ITEMS, TAB_ITEMS, type CountKey, type NavItem } from "@/lib/ui/nav";
import { Account } from "./account";
import { Frame } from "./frame";
import { MobileTabBar } from "./mobile-tab-bar";
import { NavBadge } from "./nav-data";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";

/** Server-rendered counts for a set of nav items, streamed in when the Sheet answers. */
function badgesFor(items: NavItem[], at: "side" | "tab") {
  const out: Partial<Record<CountKey, ReactNode>> = {};
  for (const { count } of items)
    if (count)
      out[count] = (
        <Suspense fallback={null}>
          <NavBadge id={count} at={at} />
        </Suspense>
      );
  return out;
}

/** The signed-in app around every page. */
export function AppShell({ email, localMode, children }: { email?: string | null; localMode: boolean; children: ReactNode }) {
  return (
    <Frame
      sidebar={<Sidebar email={email} localMode={localMode} />}
      topBar={<TopBar />}
      tabBar={<MobileTabBar badges={badgesFor([...TAB_ITEMS, ...MORE_ITEMS], "tab")} sheetBadges={badgesFor(MORE_ITEMS, "side")} account={<Account email={email} localMode={localMode} variant="sheet" />} />}
    >
      {children}
    </Frame>
  );
}
