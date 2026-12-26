"use client";

import { usePathname } from "next/navigation";
import { pageTitle } from "@/lib/ui/nav";
import { SearchButton } from "./palette-context";

/** The phone header: where you are, and search. The page's own h1 stays in the page. */
export function TopBar() {
  const title = pageTitle(usePathname());
  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 bg-surface px-4 pt-[env(safe-area-inset-top,0px)] shadow-[0_1px_0_var(--border)] md:hidden print:hidden">
      <p className="min-w-0 flex-1 truncate text-heading">{title}</p>
      <SearchButton variant="bar" />
    </header>
  );
}
