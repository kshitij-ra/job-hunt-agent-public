"use client";

import { useState } from "react";
import { markSkillLearned } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { plural } from "@/lib/ui/format";

/**
 * "Mark as learned...": asks what you built, in a dialog. The text is held in
 * state, so a failed save (or an inline error) keeps what you typed. Without
 * JavaScript the same form sits in the card.
 */
export function MarkLearned({ skill, rescores, back, error }: { skill: string; /** Jobs that will be re-scored; 0 when none, or when on-demand runs aren't set up. */ rescores: number; back: string; error?: string }) {
  const [evidence, setEvidence] = useState("");
  const [link, setLink] = useState("");
  const save = rescores ? `Save and re-score ${plural(rescores, "job")}` : "Save";
  const question = `What did you build with ${skill}?`;
  const hint = `One honest sentence, such as “Built a small ${skill} project that…, tested with…”.`;
  const hidden = (
    <>
      <input type="hidden" name="skill" value={skill} />
      <input type="hidden" name="back" value={back} />
    </>
  );
  return (
    <>
      <span data-js-only="" className="inline-flex">
        <Dialog
          trigger={
            <Button>
              Mark as learned…<span className="sr-only"> ({skill})</span>
            </Button>
          }
          title={`Mark ${skill} as learned`}
          description={`This is added to your experience bank${rescores ? `, and ${plural(rescores, "job")} ${rescores === 1 ? "is" : "are"} re-scored` : ""}.`}
        >
          <form action={markSkillLearned} className="flex flex-col gap-4">
            {hidden}
            <Field label={question} hint={hint} error={evidence.trim() ? undefined : error}>
              <Textarea name="evidence" rows={3} required value={evidence} onChange={(e) => setEvidence(e.currentTarget.value)} />
            </Field>
            <Field label="Link (optional)" hint="A GitHub repository or a blog post.">
              <Input name="link" inputMode="url" autoComplete="off" value={link} onChange={(e) => setLink(e.currentTarget.value)} />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <DialogClose render={<Button />}>Cancel</DialogClose>
              <SubmitButton variant="primary">{save}</SubmitButton>
            </div>
          </form>
        </Dialog>
      </span>
      <noscript>
        <form action={markSkillLearned} className="flex w-full flex-col gap-3">
          {hidden}
          <Field label={question} hint={hint} error={error}>
            <Textarea name="evidence" rows={2} required />
          </Field>
          <Field label="Link (optional)">
            <Input name="link" />
          </Field>
          <Button type="submit">Mark as learned</Button>
        </form>
      </noscript>
    </>
  );
}
