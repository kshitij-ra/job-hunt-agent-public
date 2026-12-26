"use client";

import { Copy, EyeOff, MoreHorizontal, RefreshCw, Table2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { bulkAction } from "@/app/actions";
import { cn } from "@/lib/ui/cn";
import { plural } from "@/lib/ui/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Menu } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";

/**
 * The job page's overflow menu. Excluding the company touches other jobs too, so it asks
 * first and says how many. A client component because copying and the dialog need the browser;
 * without JavaScript the two writes are plain buttons.
 */
export function JobMenu({ id, company, affected, sheetUrl, back }: { id: string; company: string; affected: number; sheetUrl?: string; back: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const formId = useId();

  const run = (bulk: string, f = new FormData()) => {
    f.set("ids", id);
    f.set("back", back);
    f.set("bulk", bulk);
    start(() => bulkAction(f));
  };
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success("Job id copied");
    } catch {
      toast.error(`Couldn't copy. The job id is ${id}`);
    }
  };

  return (
    <>
      <span data-js-only="" className="inline-flex">
        <Menu
          trigger={
            <button type="button" aria-label="More actions" title="More actions" disabled={pending} aria-busy={pending || undefined} className={cn(buttonVariants({ variant: "secondary", iconOnly: true }))}>
              {pending ? <Spinner /> : <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />}
            </button>
          }
          sections={[
            {
              items: [
                { label: "Re-score", icon: <RefreshCw />, onSelect: () => run("rescore") },
                { label: "Copy job id", icon: <Copy />, onSelect: () => void copyId() },
                ...(sheetUrl ? [{ label: "Open in Sheet", icon: <Table2 />, onSelect: () => void window.open(sheetUrl, "_blank", "noopener,noreferrer") }] : []),
              ],
            },
            ...(company ? [{ items: [{ label: "Exclude company…", icon: <EyeOff />, tone: "danger" as const, onSelect: () => setOpen(true) }] }] : []),
          ]}
        />
      </span>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Exclude ${company}?`}
        description={`${plural(affected, "job")} will be marked excluded, and future searches will skip this company. Undo it in Settings.`}
        footer={
          <>
            <DialogClose render={<Button />}>Keep it</DialogClose>
            <Button variant="danger" onClick={() => (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit()}>
              Exclude company
            </Button>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setOpen(false);
            run("exclude_company", f);
          }}
        >
          <Field label="Reason (optional)">
            <Input name="reason" autoComplete="off" />
          </Field>
        </form>
      </Dialog>
      <noscript>
        <form action={bulkAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="ids" value={id} />
          <input type="hidden" name="back" value={back} />
          <Button type="submit" name="bulk" value="rescore">
            Re-score
          </Button>
          {company && (
            <Button type="submit" name="bulk" value="exclude_company" variant="danger">
              Exclude company
            </Button>
          )}
        </form>
      </noscript>
    </>
  );
}
