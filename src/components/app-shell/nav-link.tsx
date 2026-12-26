"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/ui/cn";
import { isActivePath } from "@/lib/ui/nav";

// The icon rail: md up to (not including) lg. Only there does a nav item need a tooltip.
const RAIL = "(min-width: 48rem) and (width < 64rem)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(RAIL);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** A sidebar item. `icon` and `badge` come in as elements, so the server can render them. */
export function NavLink({ href, label, icon, badge }: { href: string; label: string; icon: ReactNode; badge?: ReactNode }) {
  const active = isActivePath(usePathname(), href);
  const rail = useSyncExternalStore(subscribe, () => window.matchMedia(RAIL).matches, () => false);
  return (
    <Tooltip label={label} side="right" disabled={!rail}>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "press relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-body font-medium max-lg:justify-center max-lg:px-0 pointer-coarse:h-11",
          active ? "bg-accent-subtle text-accent-text" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate max-lg:sr-only">{label}</span>
        {badge}
      </Link>
    </Tooltip>
  );
}
