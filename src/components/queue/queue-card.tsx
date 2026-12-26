import { FileText, FolderOpen, Landmark, Mail, MessageSquareText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { setStatus } from "@/app/actions";
import { CtcLine } from "@/components/ctc";
import { StatusMenu } from "@/components/status-menu";
import { EligibilityBadge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { Deadline } from "@/components/ui/deadline";
import { ExtLink } from "@/components/ui/ext-link";
import { renderIcon, type IconLike } from "@/components/ui/icon";
import { ScoreBadge } from "@/components/ui/score-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { ctcView } from "@/lib/ctc";
import { finalOf, num } from "@/lib/dashboard/logic";
import { daysUntil } from "@/lib/govt/logic";
import type { Row } from "@/lib/schema";
import type { Thresholds } from "@/lib/ui/bands";
import { plural } from "@/lib/ui/format";
import { sourceLabel } from "@/lib/ui/labels";
import { humanize, statusMeta } from "@/lib/ui/status";

const TITLE = "text-heading text-accent-text underline-offset-2 wrap-break-word hover:underline";

/** A place in the queue, the content, and the actions on the right (under it on a phone). */
function Shell({ position, children, actions }: { position: number; children: ReactNode; actions: ReactNode }) {
  return (
    <Card as="li" className="flex flex-wrap items-start gap-x-4 gap-y-3">
      <span className="w-6 text-heading text-fg-subtle tabular-nums">
        <span className="sr-only">Number </span>
        {position}
      </span>
      <div className="min-w-0 flex-1 basis-60 space-y-2">{children}</div>
      <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div>
    </Card>
  );
}

function FileLink({ href, icon, children }: { href: string; icon: IconLike; children: string }) {
  return href ? (
    <span className="inline-flex items-center gap-1.5 text-fg-subtle pointer-coarse:min-h-11">
      {renderIcon(icon)}
      <ExtLink href={href}>{children}</ExtLink>
    </span>
  ) : null;
}

const Links = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-body empty:hidden">{children}</div>;

/**
 * One job in the apply queue. The link names and the two warnings are what
 * prompts/claude-chrome-apply.md tells the apply agent to look for: keep the words.
 */
export function QueueJobCard({ job: r, position, activeCount, maxActive, thresholds, targetLpa, today }: { job: Row; position: number; activeCount: number; maxActive: number; thresholds: Thresholds; targetLpa: number | null; today: string }) {
  const ats = r.ats_type && r.ats_type !== "unknown" ? sourceLabel(r.ats_type) : "";
  return (
    <Shell
      position={position}
      actions={
        <>
          <form action={setStatus}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="back" value="/queue" />
            <input type="hidden" name="status" value="applied" />
            <SubmitButton pendingLabel="Marking…">Mark applied</SubmitButton>
          </form>
          <StatusMenu id={r.id} status={r.status} back="/queue" />
        </>
      }
    >
      <div>
        <div className="flex items-start gap-2">
          <ScoreBadge score={finalOf(r)} override={r.my_score ? { ai: num(r.ai_score) } : undefined} thresholds={thresholds} />
          <h3 className="min-w-0">
            <Link className={TITLE} href={`/jobs/${r.id}`}>
              {r.title}
            </Link>
          </h3>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-small text-fg-muted">
          <span className="min-w-0 wrap-break-word">{[r.company, r.location, ats].filter(Boolean).join(" · ")}</span>
          {r.deadline && <Deadline days={daysUntil(r.deadline, today)} date={r.deadline} />}
        </p>
        <CtcLine ctc={ctcView(r, targetLpa)} target={targetLpa} />
      </div>
      {r.liveness === "closed" && <Callout tone="danger">Posting appears closed. Check it before applying.</Callout>}
      {r.materials_status !== "approved" && <Callout tone="warning">Materials not approved yet ({statusMeta("materials", r.materials_status).label.toLowerCase()}). Open the job to review them.</Callout>}
      {activeCount >= maxActive && (
        <Callout tone="warning">
          You already have {plural(activeCount, "active application")} at {r.company}.
        </Callout>
      )}
      <Links>
        <ExtLink href={r.apply_url} className="font-medium">
          Apply page
        </ExtLink>
        <FileLink href={r.resume_pdf_link} icon={FileText}>
          Resume PDF
        </FileLink>
        <FileLink href={r.resume_docx_link} icon={FileText}>
          DOCX
        </FileLink>
        <FileLink href={r.cover_letter_link} icon={Mail}>
          Cover letter
        </FileLink>
        <FileLink href={r.screening_answers_link} icon={MessageSquareText}>
          Screening answers
        </FileLink>
      </Links>
    </Shell>
  );
}

/** One government application. "Applied" is in the status menu, which also asks for the application number. */
export function QueueGovtCard({ notice: r, position, today }: { notice: Row; position: number; today: string }) {
  const title = `${r.organization ? `${r.organization}: ` : ""}${r.post_names || r.title}`;
  const mode = r.application_mode && r.application_mode !== "unknown" ? `${humanize(r.application_mode)} application` : "";
  return (
    <Shell position={position} actions={<StatusMenu id={r.id} status={r.status} kind="govt" back="/queue" />}>
      <div>
        <h3 className="line-clamp-2" title={title}>
          <Link className={TITLE} href={`/govt/${r.id}`}>
            {title}
          </Link>
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-fg-muted">
          <EligibilityBadge value={r.eligibility} />
          <Deadline days={daysUntil(r.application_end, today)} date={r.application_end} />
          <span>{[r.fee_for_me ? `Fee for you: ${r.fee_for_me}` : "Fee not stated", mode].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      {r.status === "needs_me" && (
        <Callout tone="attention" title="Needs you">
          <span className="wrap-break-word">{r.needs_me_reason || "The reason is in the notes."}</span>
        </Callout>
      )}
      {!r.kit_link && <Callout tone="warning">No application kit yet. Open the notice and build it there.</Callout>}
      <Links>
        <FileLink href={r.kit_link} icon={FolderOpen}>
          Application kit
        </FileLink>
        <FileLink href={r.notification_url} icon={Landmark}>
          Official notice
        </FileLink>
        <ExtLink href={r.apply_url || r.official_url} className="font-medium">
          Apply page
        </ExtLink>
      </Links>
    </Shell>
  );
}
