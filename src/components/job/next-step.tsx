import { EyeOff } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { bulkAction, markFollowedUp, setStatus } from "@/app/actions";
import { NextStepCard } from "@/components/next-step-card";
import { ButtonLink } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { StatusIcon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Row, Status } from "@/lib/schema";
import { jobHref } from "@/lib/ui/job-page";
import type { NextStep } from "@/lib/ui/next-step";
import { ExtButton } from "./ext-button";

// Full width on a phone, side by side from md up.
const GROW = "max-md:w-full";

/** Draws a `NextStep` and gives each kind its buttons. Every button is a form or a link, so it works without JavaScript. */
export function JobNextStep({ row, step, here, listBack }: { row: Row; step: NextStep; /** This page on its current tab, where writes return. */ here: string; listBack?: string }) {
  const ids = (name: "id" | "ids") => (
    <>
      <input type="hidden" name={name} value={row.id} />
      <input type="hidden" name="back" value={here} />
    </>
  );
  const move = (status: Status, label: string, variant: "primary" | "secondary" = "secondary"): ReactElement => (
    <form action={setStatus} className={GROW}>
      {ids("id")}
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant={variant} className={GROW}>
        {label}
      </SubmitButton>
    </form>
  );
  const generate = (label: string, variant: "primary" | "secondary" = "primary") => (
    <form action={bulkAction} className={GROW}>
      {ids("ids")}
      <input type="hidden" name="bulk" value="generate" />
      <SubmitButton variant={variant} pendingLabel="Starting…" className={GROW}>
        {label}
      </SubmitButton>
    </form>
  );
  const exclude = (
    <form action={setStatus} className={GROW}>
      {ids("id")}
      <input type="hidden" name="status" value="excluded" />
      <ConfirmSubmit
        tone="danger"
        icon={<EyeOff />}
        className={GROW}
        title="Exclude this job?"
        description="It'll be hidden from your lists. You can restore it from the Excluded view."
        confirmLabel="Exclude job"
        reason={{ name: "reason", label: "Why are you excluding it?", required: true }}
      >
        Exclude…
      </ConfirmSubmit>
    </form>
  );
  const applyPage = (variant: "primary" | "secondary" = "primary") => (
    <ExtButton href={row.apply_url || row.url} variant={variant} className={GROW}>
      Open apply page
    </ExtButton>
  );

  const actions: Record<NextStep["kind"], ReactNode> = {
    posting_closed: (
      <>
        <ExtButton href={row.url || row.apply_url} className={GROW}>
          Check the posting
        </ExtButton>
        {exclude}
      </>
    ),
    needs_me: (
      <>
        {applyPage()}
        {move("applying", "Mark resolved")}
      </>
    ),
    applying: (
      <>
        {applyPage("secondary")}
        {move("applied", "Mark applied")}
      </>
    ),
    learn_first: (
      <>
        <ExtButton href={row.learning_plan_link} variant="primary" className={GROW}>
          Open learning plan
        </ExtButton>
        <ButtonLink href="/skills" className={GROW}>
          See skills
        </ButtonLink>
      </>
    ),
    materials_running: null,
    materials_stuck: generate("Generate again"),
    review_materials: (
      <ButtonLink href={`${jobHref(row.id, "materials", listBack)}#approve`} variant="primary" className={GROW}>
        Review materials
      </ButtonLink>
    ),
    generate: generate("Generate materials"),
    queue_approved: move("ready_to_apply", "Move to apply queue", "primary"),
    apply: (
      <>
        {applyPage()}
        {move("applied", "Mark applied")}
      </>
    ),
    apply_without_materials: (
      <>
        {generate("Generate materials")}
        {applyPage("secondary")}
        {move("applied", "Mark applied")}
      </>
    ),
    follow_up: (
      <form action={markFollowedUp} className={GROW}>
        {ids("id")}
        <SubmitButton variant="primary" className={GROW}>
          Mark followed up
        </SubmitButton>
      </form>
    ),
    waiting: null,
    responded: (
      <ButtonLink href={jobHref(row.id, "activity", listBack)} className={GROW}>
        Add notes
      </ButtonLink>
    ),
    unscored: (
      <>
        <form action={bulkAction} className={GROW}>
          {ids("ids")}
          <input type="hidden" name="bulk" value="rescore" />
          <SubmitButton pendingLabel="Starting…" className={GROW}>
            Score it now
          </SubmitButton>
        </form>
        {exclude}
      </>
    ),
    undecided: (
      <>
        {move("shortlisted", "Shortlist", "primary")}
        {exclude}
      </>
    ),
    weak_match: (
      <>
        {move("shortlisted", "Shortlist anyway")}
        {exclude}
      </>
    ),
    closed_out: move("shortlisted", "Restore to shortlist"),
  };

  return (
    <NextStepCard title={step.title} body={step.body} tone={step.tone} icon={<StatusIcon name={step.icon} size={18} />}>
      {actions[step.kind]}
    </NextStepCard>
  );
}
