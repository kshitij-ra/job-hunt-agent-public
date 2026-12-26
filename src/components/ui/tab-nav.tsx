import Link from "next/link";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";

export interface TabItem {
  label: string;
  href: string;
  active?: boolean;
  count?: number;
}

/**
 * Sections of one page (a job's Overview, Materials, Description, Activity),
 * as links. They aren't ARIA tabs: each one changes the URL and renders on the
 * server, so links are the honest semantics and they work without JavaScript.
 */
export function TabNav({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label}>
      <ul className="flex gap-5 overflow-x-auto border-b border-border">
        {items.map((it) => (
          <li key={it.label} className="shrink-0">
            <Link
              href={it.href}
              aria-current={it.active ? "page" : undefined}
              className={cn(
                "press -mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-body whitespace-nowrap pointer-coarse:h-11",
                it.active ? "border-accent font-medium text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {it.label}
              {it.count !== undefined && <span className="tabular-nums text-fg-subtle">{formatCount(it.count)}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
