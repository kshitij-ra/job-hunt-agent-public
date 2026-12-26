import Link from "next/link";
import { Suspense } from "react";
import { cn } from "@/lib/ui/cn";
import { NAV_GROUPS, SETTINGS_ITEM, type NavItem } from "@/lib/ui/nav";
import { Account } from "./account";
import { NavBadge, RunDot } from "./nav-data";
import { NavIcon } from "./nav-icons";
import { NavLink } from "./nav-link";
import { SearchButton } from "./palette-context";
import { ThemeToggle } from "./theme-toggle";

function Item({ item }: { item: NavItem }) {
  return (
    <li>
      <NavLink
        href={item.href}
        label={item.label}
        icon={<NavIcon href={item.href} />}
        badge={
          item.count && (
            <Suspense fallback={null}>
              <NavBadge id={item.count} />
            </Suspense>
          )
        }
      />
    </li>
  );
}

/** The desktop navigation: 232 px from lg, a 64 px icon rail at md, gone below md. */
export function Sidebar({ email, localMode }: { email?: string | null; localMode: boolean }) {
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 flex h-dvh w-16 shrink-0 flex-col gap-4 overflow-y-auto bg-surface p-2 shadow-[1px_0_0_var(--border)] max-md:hidden lg:w-58 lg:p-3 print:hidden"
    >
      <Link href="/" className="flex h-9 shrink-0 items-center gap-2 rounded-md px-2.5 max-lg:justify-center max-lg:gap-1 max-lg:px-0">
        <span aria-hidden="true" className="text-heading lg:hidden">
          JH
        </span>
        <span className="text-heading max-lg:sr-only">Job Hunt</span>
        <Suspense fallback={null}>
          <RunDot />
        </Suspense>
      </Link>
      <SearchButton variant="sidebar" />
      {NAV_GROUPS.map((group, i) => (
        <div key={group.label ?? i} className={cn(group.label && "max-lg:border-t max-lg:border-border max-lg:pt-3")}>
          {group.label && <p className="px-2.5 pb-1 text-caption text-fg-subtle max-lg:sr-only">{group.label}</p>}
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <Item key={item.href} item={item} />
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto space-y-2">
        <ul>
          <Item item={SETTINGS_ITEM} />
        </ul>
        <ThemeToggle />
        <Account email={email} localMode={localMode} variant="sidebar" />
      </div>
    </nav>
  );
}
