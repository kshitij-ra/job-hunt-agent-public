/**
 * A job's CTC: the figure, whether it was posted or estimated, and a flag
 * when it's below your minimum (preferences.min_ctc_lpa). Display only: CTC
 * never changes the score and never goes into materials.
 */
import type { CtcViewModel } from "@/lib/ctc";
import { ExtLink } from "./ui/ext-link";

const ESTIMATE_HINT = "Estimated from public salary data, not from the posting. Check it before you rely on it.";

/** One line: "₹12–18 LPA · Posted" or "₹14–22 LPA · Estimate (medium) · Source ↗", plus the flag. */
export function CtcLine({ ctc, target, detail = false }: { ctc: CtcViewModel | null; target: number | null; detail?: boolean }) {
  if (!ctc) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-small">
      <span className="font-medium tabular-nums text-fg">{ctc.label}</span>
      {ctc.basis === "posted" ? (
        <span className="text-fg-muted">· Posted{ctc.converted ? " (converted from USD)" : ""}</span>
      ) : (
        <span className="text-fg-muted" title={ESTIMATE_HINT}>
          · Estimate{ctc.confidence ? ` (${ctc.confidence} confidence)` : ""}
          {ctc.sourceUrl && (
            <>
              {" · "}
              <ExtLink href={ctc.sourceUrl}>{detail && ctc.sourceCount > 1 ? `Source 1 of ${ctc.sourceCount}` : "Source"}</ExtLink>
            </>
          )}
        </span>
      )}
      {ctc.below && target !== null && <span className="font-medium text-warning-text">· Below your {target} LPA minimum</span>}
    </span>
  );
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** For the job detail page: every source of an estimate. */
export function CtcSources({ source }: { source: string }) {
  const urls = source.split(/\s+/).filter((u) => /^https?:\/\//i.test(u) && hostOf(u));
  if (!urls.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-small">
      {urls.map((u) => (
        <li key={u} className="truncate" title={u}>
          <ExtLink href={u}>{hostOf(u)}</ExtLink>
        </li>
      ))}
    </ul>
  );
}
