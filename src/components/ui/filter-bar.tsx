import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import type { FilterChip } from "@/lib/ui/filters";
import { Badge } from "./badge";
import { Button, ButtonLink } from "./button";
import { FilterChips } from "./filter-chips";
import { Popover } from "./popover";
import { SearchInput } from "./search-input";

/**
 * The GET form at the top of a list. Slots, left to right:
 * - `views`: a SegmentedControl of status views (links; sits above the row);
 * - the search box (`search`), then `primary` controls such as "Min score";
 * - a "More filters" popover holding `more` and counting the hidden filters that are on (`moreCount`);
 * - `actions`: density, export;
 * - under it, a chip for each active filter.
 * `hidden` carries params the form must keep (sort, dir). Everything is a plain GET, so
 * it works without JavaScript: there the `more` fields show in the page instead of the popover.
 */
export function FilterBar({
  action,
  hidden = {},
  views,
  search,
  primary,
  more,
  moreCount = 0,
  moreLabel = "More filters",
  actions,
  chips = [],
  clearHref,
  resetHref,
}: {
  action: string;
  hidden?: Record<string, string | undefined>;
  views?: ReactNode;
  search?: { name?: string; defaultValue?: string; label?: string };
  primary?: ReactNode;
  more?: ReactNode;
  moreCount?: number;
  moreLabel?: string;
  actions?: ReactNode;
  chips?: FilterChip[];
  /** "Clear all" on the chip row. */
  clearHref: string;
  /** "Reset" inside the popover; defaults to `clearHref`. */
  resetHref?: string;
}) {
  return (
    <form method="get" action={action} className="flex flex-col gap-3">
      {Object.entries(hidden).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      {views}
      <div className="flex flex-wrap items-end gap-2">
        {search && <SearchInput name={search.name} defaultValue={search.defaultValue} label={search.label} className="min-w-56 flex-1 md:max-w-sm" />}
        {primary}
        {more && (
          <>
            <Popover
              intoForm
              title="More filters"
              className="max-h-[calc(100dvh-8rem)] overflow-y-auto"
              trigger={
                <Button type="button" icon={SlidersHorizontal} data-js-only="">
                  {moreLabel}
                  {moreCount > 0 && (
                    <Badge tone="info" size="sm">
                      {moreCount}
                    </Badge>
                  )}
                </Button>
              }
            >
              <div className="flex flex-col gap-4">
                {more}
                <div className="flex items-center justify-between gap-2">
                  <Button type="submit" variant="primary">
                    Apply filters
                  </Button>
                  <ButtonLink href={resetHref ?? clearHref} variant="ghost">
                    Reset
                  </ButtonLink>
                </div>
              </div>
            </Popover>
            {/* No JavaScript: the popover isn't there, so the fields sit in the page. */}
            <noscript>
              <div className="flex w-full flex-wrap items-end gap-2">
                {more}
                <Button type="submit" variant="primary">
                  Apply filters
                </Button>
              </div>
            </noscript>
          </>
        )}
        {actions}
      </div>
      <FilterChips chips={chips} clearHref={clearHref} />
    </form>
  );
}
