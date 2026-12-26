import { ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";
import { setStatus } from "@/app/actions";
import { buttonVariants } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Row } from "@/lib/schema";
import { formatCount } from "@/lib/ui/format";

/** The jobs the apply agent is stuck on: why, the page to fix it on, and "Mark resolved", which hands the job back (applying). */
export function NeedsYou({ jobs }: { jobs: Row[] }) {
  if (!jobs.length) return null;
  return (
    <Callout tone="attention">
      <h2 className="text-heading">Needs you ({formatCount(jobs.length)})</h2>
      <ul className="mt-2 space-y-3">
        {jobs.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 basis-60 text-body wrap-break-word">
              <Link className="font-medium underline underline-offset-2" href={`/jobs/${r.id}`}>
                {r.title} at {r.company}
              </Link>
              : {!r.needs_me_reason || r.needs_me_reason === "see notes" ? "the reason is in the job's notes" : r.needs_me_reason}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {/^https?:\/\//i.test(r.apply_url ?? "") && (
                <a className={buttonVariants({ size: "sm" })} href={r.apply_url} target="_blank" rel="noreferrer">
                  Open apply page
                  <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              )}
              <form action={setStatus}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="back" value="/queue" />
                <input type="hidden" name="status" value="applying" />
                <SubmitButton size="sm" icon={<Check />}>
                  Mark resolved
                </SubmitButton>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </Callout>
  );
}
