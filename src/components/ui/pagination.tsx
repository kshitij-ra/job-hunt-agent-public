import { formatCount } from "@/lib/ui/format";
import { showingLabel } from "@/lib/ui/filters";
import { ButtonLink } from "./button";

/**
 * "Showing 1–100 of 1,284" and a link that grows the page size. The URL holds the
 * size (`limit`), so a reload or a shared link shows the same rows.
 */
export function Pagination({ shown, total, moreHref, step = 100 }: { shown: number; total: number; moreHref: string; step?: number }) {
  const left = total - shown;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
      <p className="text-small text-fg-muted tabular-nums">{showingLabel(shown, total)}</p>
      {left > 0 && (
        <ButtonLink href={moreHref} scroll={false} variant="secondary" size="sm">
          Show {formatCount(Math.min(step, left))} more
        </ButtonLink>
      )}
    </div>
  );
}
