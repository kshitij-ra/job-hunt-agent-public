/**
 * The shell's two Sheet reads: nav counts and the last run. Each is wrapped in
 * Suspense by its caller, so the shell never waits for the Sheet, and each
 * swallows its errors: the page shows its own, and the nav works without counts.
 */
import { TriangleAlert } from "lucide-react";
import { cache } from "react";
import { getConfig, getGovtJobs, getJobs, getRuns, today } from "@/lib/dashboard/data";
import { cn } from "@/lib/ui/cn";
import { navBadge, navCounts, type CountKey, type NavCounts } from "@/lib/ui/nav";

const getNavCounts = cache(async (): Promise<NavCounts | null> => {
  try {
    const cfg = getConfig();
    const [jobs, govt] = await Promise.all([getJobs(), getGovtJobs().catch(() => [])]);
    // The same "today" the list pages use, so a badge matches what its page shows.
    return navCounts(jobs, govt, cfg.follow_up, today());
  } catch {
    return null;
  }
});

/**
 * A nav item's count. `side`: a pill at the row's end, shrinking to a corner dot
 * on the icon rail. `tab`: over the icon in the mobile tab bar.
 */
export async function NavBadge({ id, at = "side" }: { id: CountKey; at?: "side" | "tab" }) {
  const counts = await getNavCounts();
  const badge = counts && navBadge(id, counts);
  if (!badge) return null;
  const dot = badge.attention ? "bg-tone-attention-solid" : "bg-fg-subtle";
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5",
        at === "side" && "max-lg:absolute max-lg:top-1.5 max-lg:right-2",
        at === "tab" && "absolute top-1 left-1/2 ml-1.5 gap-0.5",
      )}
    >
      {/* The dot marks "needs attention"; on the rail it also stands in for the pill, which doesn't fit. */}
      <span aria-hidden="true" className={cn("size-2 rounded-full", dot, !badge.attention && (at === "side" ? "lg:hidden" : "hidden"))} />
      {badge.count !== null && (
        <span aria-hidden="true" className={cn("min-w-5 rounded-full bg-surface-3 px-1.5 text-center text-caption text-fg tabular-nums", at === "side" && "max-lg:hidden")}>
          {badge.count}
        </span>
      )}
      <span className="sr-only">, {badge.text}</span>
    </span>
  );
}

/** Beside the brand: a green dot when the last daily run had no errors, a warning sign when it had some. */
export async function RunDot() {
  let errors: string;
  try {
    const last = (await getRuns()).reduce<Record<string, string> | null>((a, r) => (!a || (r.started ?? "") >= (a.started ?? "") ? r : a), null);
    if (!last) return null;
    errors = (last.errors ?? "").trim();
  } catch {
    return null;
  }
  const text = errors ? "The last daily run had errors" : "The last daily run had no errors";
  return (
    <span title={text} className="inline-flex shrink-0 items-center">
      {errors ? (
        <TriangleAlert size={12} strokeWidth={1.75} aria-hidden="true" className="text-warning-text" />
      ) : (
        <span aria-hidden="true" className="size-2 rounded-full bg-tone-success-solid" />
      )}
      <span className="sr-only">. {text}</span>
    </span>
  );
}
