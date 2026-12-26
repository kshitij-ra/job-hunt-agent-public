import { X } from "lucide-react";
import Link from "next/link";
import type { FilterChip } from "@/lib/ui/filters";

/**
 * The filters that are on, one chip each. A chip is a link to the same list
 * without that filter; "Clear all" removes every one. The data comes from the
 * pure `activeFilterChips` in src/lib/ui/filters.ts.
 */
export function FilterChips({ chips, clearHref }: { chips: FilterChip[]; clearHref: string }) {
  if (!chips.length) return null;
  return (
    <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <li key={c.key}>
          <Link
            href={c.removeHref}
            aria-label={c.removeLabel}
            className="chip press inline-flex h-6 items-center gap-1 rounded-sm bg-accent-subtle px-2 text-caption text-accent-text hover:bg-surface-3"
          >
            {c.label}
            <X size={12} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </li>
      ))}
      <li>
        <Link href={clearHref} className="rounded-sm text-small text-accent-text underline-offset-2 hover:underline">
          Clear all
        </Link>
      </li>
    </ul>
  );
}
