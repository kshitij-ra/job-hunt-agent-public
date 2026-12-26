import { Check, FileText, FolderOpen, Mail, MessageSquareText, RefreshCw, ScanText, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { diffWords } from "diff";
import { approveMaterials, regenerate, saveResumeEdits } from "@/app/actions";
import { Badge, MaterialsBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { Diff } from "@/components/ui/diff";
import { EmptyState } from "@/components/ui/empty-state";
import { ExtLink } from "@/components/ui/ext-link";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { renderIcon, type IconLike } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { docToText, type ResumeRecord } from "@/lib/materials/model";
import type { Row } from "@/lib/schema";
import { cn } from "@/lib/ui/cn";
import { plural } from "@/lib/ui/format";
import { atsLabel, drivePreview, issueLabel, issueWhere, plainMaster, SEVERITY, sourceName, truthWords } from "@/lib/ui/job-page";

/** What the editor needs from the profile: names for the ids in the record, and the master resume to compare with. */
export interface ResumeSources {
  names: ReadonlyMap<string, string>;
  master: string;
}

const LINKS: [column: string, label: string, icon: IconLike][] = [
  ["resume_pdf_link", "Resume PDF", FileText],
  ["resume_docx_link", "Resume DOCX", FileText],
  ["cover_letter_link", "Cover letter", Mail],
  ["screening_answers_link", "Screening answers", MessageSquareText],
  ["drive_folder_link", "Drive folder", FolderOpen],
];

/** The Materials tab. The resume record comes from Drive and may be missing (`record` null) or unreadable (`error`); the rest works without it. */
export function JobMaterials({ row, back, record, error, sources }: { row: Row; back: string; record: ResumeRecord | null; error?: string; sources: ResumeSources | null }) {
  const status = row.materials_status || "none";
  const links = LINKS.filter(([k]) => row[k]);
  const running = status === "queued" || status === "generating";

  if (!links.length && !record)
    return (
      <div className="space-y-4">
        {error && <DriveProblem error={error} />}
        <Card>
          {running ? (
            <EmptyState icon={FileText} title="Materials are being generated">
              Refresh in a few minutes. You can start again below if nothing appears.
            </EmptyState>
          ) : status === "failed" ? (
            <EmptyState icon={FileText} title="Generating materials failed">
              Nothing was saved for this job. Try again below.
            </EmptyState>
          ) : (
            <EmptyState icon={FileText} title="No materials yet">
              Generate a tailored resume, cover letter and screening answers for this job.
            </EmptyState>
          )}
          <div className="mx-auto max-w-prose">
            <GenerateForm row={row} back={back} first />
          </div>
        </Card>
      </div>
    );

  const preview = row.resume_pdf_link ? drivePreview(row.resume_pdf_link) : null;
  return (
    <div className="space-y-4">
      {error && <DriveProblem error={error} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Card>
            <CardHeader title="Your materials" actions={<MaterialsBadge status={status} />} />
            <div className="space-y-4">
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-body">
                {links.map(([k, label, icon]) => (
                  <li key={k} className="inline-flex items-center gap-1.5 text-fg-muted pointer-coarse:min-h-8">
                    {renderIcon(icon)}
                    <ExtLink href={row[k]}>{label}</ExtLink>
                  </li>
                ))}
              </ul>
              <CheckSummary row={row} coverage={record?.ats.keyword_coverage} />
              <ApproveForm row={row} back={back} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Generate a new version" />
            <GenerateForm row={row} back={back} />
          </Card>
        </div>
        {preview && (
          <Card inset className="min-w-0">
            <CardHeader title="Resume preview" />
            <iframe src={preview} loading="lazy" title="Resume preview" className="h-128 w-full border-t border-border bg-surface-2" />
          </Card>
        )}
      </div>

      {record && sources && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <ResumeEditor row={row} back={back} record={record} names={sources.names} />
          <div className="grid min-w-0 gap-4">
            <TruthCard record={record} names={sources.names} />
            <AtsCard record={record} />
            <Card>
              <CardHeader title="Changes from your master resume" />
              {/* Focusable, so the keyboard can scroll it. */}
              <div role="region" aria-label="Changes from your master resume" tabIndex={0} className="max-h-128 overflow-y-auto">
                <Diff parts={diffWords(plainMaster(sources.master), docToText(record.doc))} />
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function DriveProblem({ error }: { error: string }) {
  return (
    <Callout tone="warning" title="Resume editing isn't available right now">
      <span className="wrap-break-word">{error}</span>
    </Callout>
  );
}

function CheckSummary({ row, coverage }: { row: Row; coverage?: number }) {
  const truth = truthWords(row.truth_check);
  if (!truth && !row.resume_ats_score) return null;
  return (
    <div className="space-y-2 text-body">
      <ul className="space-y-1.5">
        {truth && (
          <li className={cn("flex items-start gap-2", truth.flagged ? "text-danger-text" : "text-fg")}>
            <span className="mt-0.5 shrink-0">{renderIcon(truth.flagged ? ShieldAlert : ShieldCheck)}</span>
            <span className="min-w-0">Truth check: {truth.label}</span>
          </li>
        )}
        {row.resume_ats_score && (
          <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0">{renderIcon(ScanText)}</span>
            <span className="min-w-0 tabular-nums">
              ATS check: {row.resume_ats_score} out of 100
              {coverage !== undefined && `, with ${coverage}% of the job's keywords`}
            </span>
          </li>
        )}
      </ul>
      {row.ats_missing_keywords && (
        <p className="text-small text-fg-muted wrap-break-word">Keywords you don&apos;t have, so they were left out: {row.ats_missing_keywords}</p>
      )}
    </div>
  );
}

function ApproveForm({ row, back }: { row: Row; back: string }) {
  if (row.materials_status === "approved")
    return (
      <Button id="approve" disabled icon={Check}>
        Approved
      </Button>
    );
  if (row.materials_status !== "ready") return null;
  return (
    <form id="approve" action={approveMaterials} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="back" value={back} />
      {row.truth_check.startsWith("flagged") && <Checkbox name="confirm" value="yes" required label="I've reviewed the flagged claims" />}
      <SubmitButton variant="primary" pendingLabel="Approving…" icon={<Check />} className="max-md:w-full">
        Approve materials
      </SubmitButton>
    </form>
  );
}

function GenerateForm({ row, back, first }: { row: Row; back: string; first?: boolean }) {
  return (
    <form action={regenerate} className="space-y-3">
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="back" value={back} />
      <Field label="Instructions (optional)" hint="For example, “emphasize backend work” or “lead with the latency project”.">
        <Textarea name="instructions" rows={2} className="field-sizing-content" />
      </Field>
      {row.materials_status === "approved" ? (
        <ConfirmSubmit
          icon={<RefreshCw />}
          title="Regenerate approved materials?"
          description="Your approval is cleared. The job stays in the apply queue, marked “Materials not approved”, until you approve the new version."
          confirmLabel="Regenerate"
          cancelLabel="Keep current"
        >
          Regenerate materials
        </ConfirmSubmit>
      ) : (
        <SubmitButton variant={first ? "primary" : "secondary"} pendingLabel="Starting…">
          {first ? "Generate materials" : "Regenerate materials"}
        </SubmitButton>
      )}
    </form>
  );
}

/** Hand edits. The field names (`exp.<id>.<i>`, `proj.<id>.<i>`...) are what `saveResumeEdits` reads. */
function ResumeEditor({ row, back, record, names }: { row: Row; back: string; record: ResumeRecord; names: ReadonlyMap<string, string> }) {
  const t = record.tailored;
  const groups = [
    ...t.experience.map((e) => ({ prefix: "exp", id: e.employer_id, title: sourceName(e.employer_id, names), bullets: e.bullets })),
    ...t.projects.map((p) => ({ prefix: "proj", id: p.entry_id, title: `Project: ${sourceName(p.entry_id, names)}`, bullets: p.bullets })),
  ].filter((g) => g.bullets.length);
  return (
    <Card className="min-w-0">
      <CardHeader title="Edit tailored resume" description={`Version ${record.version}. Empty a bullet to remove it.`} />
      {/* A new version remounts the form, so its fields show what was saved. */}
      <form key={record.version} action={saveResumeEdits} className="space-y-5">
        <input type="hidden" name="id" value={row.id} />
        <input type="hidden" name="back" value={back} />
        <Field label="Headline">
          <Input name="headline" defaultValue={t.headline} />
        </Field>
        <Field label="Summary">
          <Textarea name="summary" rows={3} defaultValue={t.summary} className="field-sizing-content" />
        </Field>
        {groups.map((g) => (
          <fieldset key={`${g.prefix}.${g.id}`} className="min-w-0 space-y-3 border-t border-border pt-4">
            <legend className="float-left mb-3 w-full text-heading wrap-break-word">{g.title}</legend>
            {g.bullets.map((b, i) => (
              <Field key={i} label={`Bullet ${i + 1}`} hint={b.source_ids.length > 0 && `Based on ${b.source_ids.join(", ")}`} className="clear-both">
                <Textarea name={`${g.prefix}.${g.id}.${i}`} rows={2} defaultValue={b.text} className="field-sizing-content" />
              </Field>
            ))}
          </fieldset>
        ))}
        <div className="border-t border-border pt-4">
          <Field label="Skills" hint="One group per line, such as “Languages: Go, TypeScript”.">
            <Textarea name="skills" rows={4} defaultValue={t.skills.map((s) => `${s.category}: ${s.items.join(", ")}`).join("\n")} className="field-sizing-content" />
          </Field>
        </div>
        <div className="space-y-2">
          <SubmitButton variant="primary" pendingLabel="Exporting…" className="max-md:w-full">
            Save and re-export
          </SubmitButton>
          <p className="text-small text-fg-subtle">
            Makes a new PDF and DOCX and runs both checks again, without AI.{row.materials_status === "approved" && " You'll need to approve the materials again."}
          </p>
        </div>
      </form>
    </Card>
  );
}

function TruthCard({ record, names }: { record: ResumeRecord; names: ReadonlyMap<string, string> }) {
  const { issues } = record.truth;
  const notes = record.tailored.stretch_notes;
  return (
    <Card>
      <CardHeader title="Truth check" description="Every claim must trace back to your experience bank." />
      {issues.length ? (
        <ul className="space-y-4">
          {issues.map((i, k) => {
            const sev = SEVERITY[i.severity] ?? SEVERITY.P2;
            return (
              <li key={k} className="space-y-1 text-body wrap-break-word">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge tone={sev.tone}>{sev.label}</Badge>
                  <span>{issueLabel(i.type)}</span>
                </p>
                <p className="text-small text-fg-muted">{issueWhere(i.where, names)}</p>
                <p>“{i.claim}”</p>
                {i.detail && <p className="text-small text-fg-muted">{capitalize(i.detail)}</p>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-start gap-2 text-body">
          <span className="mt-0.5 shrink-0">{renderIcon(ShieldCheck)}</span>
          Every claim traces to your profile.
        </p>
      )}
      {notes.length > 0 && (
        <Callout tone="warning" title="Double-check before you send it" className="mt-4">
          <ul className="space-y-1 wrap-break-word">
            {notes.map((n, k) => (
              <li key={k}>{n}</li>
            ))}
          </ul>
        </Callout>
      )}
    </Card>
  );
}

/** Capitalises a stored sentence without touching the ids inside it. */
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function AtsCard({ record }: { record: ResumeRecord }) {
  const { ats } = record;
  return (
    <Card>
      <CardHeader title="ATS check" description={`Score ${ats.score} · ${ats.keyword_coverage}% of the job's keywords · ${plural(ats.pages, "page")}`} />
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {ats.checks.map((c) => (
          <li key={c.name} className="flex items-start gap-2 text-body">
            <span className={cn("mt-0.5 shrink-0", c.ok ? "text-success-text" : "text-danger-text")}>{renderIcon(c.ok ? Check : X)}</span>
            <span className="min-w-0 wrap-break-word">
              <span className="sr-only">{c.ok ? "Passed: " : "Failed: "}</span>
              {atsLabel(c.name, c.ok)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
