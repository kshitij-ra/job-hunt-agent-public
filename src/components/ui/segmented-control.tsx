import Link from "next/link";
import { cn } from "@/lib/ui/cn";
import { formatCount } from "@/lib/ui/format";

export interface ViewItem {
  label: string;
  href: string;
  count?: number;
  active?: boolean;
}

/**
 * Status views for a list ("Active 212 · Shortlisted 18 · ..."): a row of links
 * with counts, so it works without JavaScript and the URL holds the choice. It
 * scrolls sideways on a phone, with a fade at the edges.
 */
export function SegmentedControl({ label, items }: { label: string; items: ViewItem[] }) {
  return (
    <nav aria-label={label} className="min-w-0 max-md:[mask-image:linear-gradient(to_right,transparent,black_0.75rem,black_calc(100%-0.75rem),transparent)]">
      <ul className="flex w-max max-w-full gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-0.5 max-md:w-full max-md:px-3">
        {items.map((it) => (
          <li key={it.label} className="shrink-0">
            <Link
              href={it.href}
              aria-current={it.active ? "true" : undefined}
              className={cn(
                "press inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-small whitespace-nowrap pointer-coarse:h-11",
                it.active ? "bg-surface font-medium text-fg shadow-card" : "text-fg-muted hover:text-fg",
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
