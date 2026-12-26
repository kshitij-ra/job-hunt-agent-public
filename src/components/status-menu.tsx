"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { setGovtStatus, setStatus } from "@/app/actions";
import { cn } from "@/lib/ui/cn";
import { STATUS_GROUPS } from "@/lib/ui/status-groups";
import { statusMeta } from "@/lib/ui/status";
import { StatusBadge } from "./ui/badge";
import { Button, buttonVariants } from "./ui/button";
import { Dialog, DialogClose } from "./ui/dialog";
import { Field, Input, Select, Textarea } from "./ui/field";
import { StatusIcon } from "./ui/icon";
import { Menu } from "./ui/menu";
import { Spinner } from "./ui/spinner";

/** Statuses that ask for something first: a reason, or (government) the application number. */
const ASKS = {
  excluded: { title: "Exclude this job?", govtTitle: "Exclude this notice?", label: "Why are you excluding it?", name: "reason", required: true, confirm: "Exclude", hint: "Add a short reason, such as “needs 8 years of experience”." },
  needs_me: { title: "What needs you?", govtTitle: "What needs you?", label: "What does the apply agent need from you?", name: "reason", required: true, confirm: "Save", hint: "For example, “create an account on the company portal”." },
  applied: { title: "Mark as applied", govtTitle: "Mark as applied", label: "Application number (optional)", name: "application_no", required: false, confirm: "Mark applied", hint: "It's on the confirmation page or in the confirmation email." },
} as const;
type Ask = keyof typeof ASKS;

/**
 * The status of a job or a government notice, and the way to change it.
 * Most statuses apply at once; excluding, "needs you"
 * and applying to a government job ask for one thing first. Without JavaScript
 * a plain select and button do the same.
 */
export function StatusMenu({ id, status, kind = "job", back, className }: { id: string; status: string; kind?: "job" | "govt"; back?: string; className?: string }) {
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState<Ask>("excluded");
  const [open, setOpen] = useState(false);
  const formId = useId();
  const action = kind === "govt" ? setGovtStatus : setStatus;
  const current = status || "new";
  const asks = (s: string): s is Ask => s === "excluded" || s === "needs_me" || (s === "applied" && kind === "govt");

  const submit = (next: string, extra?: FormData) => {
    const f = extra ?? new FormData();
    f.set("id", id);
    f.set("status", next);
    if (back) f.set("back", back);
    start(() => action(f));
  };

  const spec = ASKS[ask];
  return (
    <>
      <span data-js-only="" className={cn("inline-flex", className)}>
        <Menu
          trigger={
            <button type="button" disabled={pending} aria-busy={pending || undefined} className={cn(buttonVariants({ variant: "secondary" }), "w-full gap-1 px-1.5")}>
              <span className="sr-only">Change status. Now: </span>
              <StatusBadge status={current} kind={kind} />
              {pending ? <Spinner /> : <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className="text-fg-subtle" />}
            </button>
          }
          sections={STATUS_GROUPS[kind].map((g) => ({
            label: g.label,
            items: g.statuses.map((next) => ({
              label: statusMeta(kind, next).label + (asks(next) && next !== "applied" ? "…" : ""),
              icon: <StatusIcon name={statusMeta(kind, next).icon} />,
              current: next === current,
              onSelect: () => {
                if (next === current && !asks(next)) return;
                if (asks(next)) {
                  setAsk(next);
                  setOpen(true);
                } else submit(next);
              },
            })),
          }))}
        />
      </span>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={kind === "govt" ? spec.govtTitle : spec.title}
        footer={
          <>
            <DialogClose render={<Button />}>Cancel</DialogClose>
            <Button variant="primary" onClick={() => (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit()}>
              {spec.confirm}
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
            submit(ask, f);
          }}
        >
          <Field label={spec.label} hint={spec.hint}>
            {spec.name === "reason" ? <Textarea name="reason" required={spec.required} rows={3} /> : <Input name="application_no" autoComplete="off" />}
          </Field>
        </form>
      </Dialog>
      <noscript>
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          {back && <input type="hidden" name="back" value={back} />}
          <Field label="Status">
            <Select name="status" defaultValue={current}>
              {STATUS_GROUPS[kind].flatMap((g) => g.statuses).map((s) => (
                <option key={s} value={s}>
                  {statusMeta(kind, s).label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reason (to exclude, or for “Needs you”)">
            <Input name="reason" />
          </Field>
          <Button type="submit">Change status</Button>
        </form>
      </noscript>
    </>
  );
}
