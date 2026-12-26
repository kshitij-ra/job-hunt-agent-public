import { ArrowUpRight, FileText, FolderOpen, RefreshCw, ScanText } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { makeGovtKit, recheckGovt, rereadGovt, saveGovtNotes } from "@/app/actions";
import { PostCriteria } from "@/components/govt/criteria";
import { DocStatusNote } from "@/components/govt/doc-status";
import { SheetDate } from "@/components/govt/sheet-date";
import { NextStepCard } from "@/components/next-step-card";
import { StatusMenu } from "@/components/status-menu";
import { EligibilityBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { DateText } from "@/components/ui/date-text";
import { Deadline } from "@/components/ui/deadline";
import { DescriptionList } from "@/components/ui/description-list";
import { ExtLink } from "@/components/ui/ext-link";
import { Field, Textarea } from "@/components/ui/field";
import { StatusIcon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { Timeline } from "@/components/ui/timeline";
import { getGovtDoc, getGovtJob, getHistory, today } from "@/lib/dashboard/data";
import { checkNotice } from "@/lib/govt/eligibility";
import { daysUntil } from "@/lib/govt/logic";
import { parseExtraction } from "@/lib/govt/pass";
import { loadGovtProfile } from "@/lib/govt/profile";
import { loadProfile } from "@/lib/profile";
import { formatCount } from "@/lib/ui/format";
import { govtBack, noticeHref, type RawParams } from "@/lib/ui/govt-filters";
import { govtNextStep, type GovtStepAction } from "@/lib/ui/govt-next-step";
import { categoryLabel, levelLabel } from "@/lib/ui/labels";
import { humanize } from "@/lib/ui/status";

export const metadata: Metadata = { title: "Government notice" };

const webUrl = (...urls: string[]) => urls.find((u) => /^https?:\/\//i.test((u ?? "").trim()))?.trim();

/** A button-sized link to an outside page. */
function OutLink({ href, primary, children }: { href: string; primary: boolean; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={buttonVariants({ variant: primary ? "primary" : "secondary" })}>
      {children}
      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">(opens in new tab)</span>
    </a>
  );
}

export default async function GovtDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<RawParams> }) {
  const { id } = await params;
  const sp = await searchParams;
  const msg = [sp.msg].flat()[0];
  const row = await getGovtJob(id);
  if (!row) notFound();
  const [doc, history] = await Promise.all([getGovtDoc(id), getHistory()]);
  const notice = parseExtraction(doc?.extraction_json ?? "");
  const govt = loadGovtProfile();
  const t = today();
  const official = row.doc_status === "fetched" || row.doc_status === "mirror";
  const docText = doc?.doc_text ?? "";
  const result = notice && govt ? checkNotice(notice, govt, loadProfile(), official ? docText : "", { haveOfficialText: official, today: t }) : null;
  const events = history.filter((h) => h.job_id === id).map((h) => ({ ts: h.ts, actor: h.actor, field: h.field, old: h.old ?? "", new: h.new ?? "" }));

  const back = govtBack(sp.back);
  // Every form comes back here with the list link intact.
  const self = noticeHref(id, back);
  const days = daysUntil(row.application_end, t);
  const step = govtNextStep({ row, days, hasNotice: !!notice, hasProfile: !!govt });
  const hidden = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={self} />
    </>
  );

  const applyUrl = webUrl(row.apply_url, row.official_url);
  const noticeUrl = webUrl(row.notification_url, row.official_url, row.listing_url);
  const stepAction = (a: GovtStepAction, primary: boolean) => {
    const variant = primary ? ("primary" as const) : ("secondary" as const);
    switch (a) {
      case "read":
        return (
          <form key={a} action={rereadGovt}>
            {hidden}
            <SubmitButton variant={variant} pendingLabel="Starting…">
              {row.doc_status === "pending" || !row.doc_status ? "Read the notice" : "Read the notice again"}
            </SubmitButton>
          </form>
        );
      case "build_kit":
        return (
          <form key={a} action={makeGovtKit}>
            {hidden}
            <SubmitButton variant={variant} pendingLabel="Building…">
              Build application kit
            </SubmitButton>
          </form>
        );
      case "recheck":
        return (
          <form key={a} action={recheckGovt}>
            {hidden}
            <SubmitButton variant={variant} pendingLabel="Checking…">
              Re-check eligibility
            </SubmitButton>
          </form>
        );
      case "open_apply":
        return applyUrl ? (
          <OutLink key={a} href={applyUrl} primary={primary}>
            {webUrl(row.apply_url) ? "Open apply page" : "Open official site"}
          </OutLink>
        ) : null;
      case "open_kit":
        return webUrl(row.kit_link) ? (
          <OutLink key={a} href={row.kit_link} primary={primary}>
            Open application kit
          </OutLink>
        ) : null;
      case "open_notice":
        return noticeUrl ? (
          <OutLink key={a} href={noticeUrl} primary={primary}>
            {webUrl(row.notification_url) ? "Open the notice" : webUrl(row.official_url) ? "Open official site" : "Open the listing"}
          </OutLink>
        ) : null;
      case "see_criteria":
        return (
          <a key={a} href="#criteria" className={buttonVariants({ variant })}>
            See the criteria
          </a>
        );
    }
  };
  // An action without a link renders nothing, so "primary" goes to the first one that can be drawn.
  const usable = step.actions.filter((a) => (a === "open_apply" ? applyUrl : a === "open_kit" ? webUrl(row.kit_link) : a === "open_notice" ? noticeUrl : true));

  const vacancies = Number(row.vacancies);
  const meta = [row.level && levelLabel(row.level), row.state, row.role_category && categoryLabel(row.role_category), row.advt_no && `Advt ${row.advt_no}`].filter(Boolean).join(" · ");
  const posts = row.post_names || row.title;

  return (
    <div className="space-y-6">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader
        back={{ href: back, label: "Back to Government jobs" }}
        title={row.organization || row.title}
        description={row.organization ? <span className="wrap-anywhere">{posts}</span> : undefined}
        meta={
          <>
            <EligibilityBadge value={row.eligibility} />
            {meta && <span className="min-w-0 text-small wrap-break-word text-fg-muted">{meta}</span>}
          </>
        }
        actions={<StatusMenu id={id} status={row.status} kind="govt" back={self} />}
      />

      <NextStepCard title={step.title} body={step.body} tone={step.tone} icon={<StatusIcon name={step.icon} />}>
        {usable.length ? usable.map((a, i) => stepAction(a, i === 0)) : undefined}
      </NextStepCard>

      <DocStatusNote row={row} />

      {/* The dates come first in the page, so a phone shows them before the criteria; on desktop they sit on the right and stay in view. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <aside aria-label="Dates, fees and links" className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--sticky-top,0px)+1rem)] lg:-m-1 lg:max-h-[calc(100dvh-var(--sticky-top,0px)-2rem)] lg:overflow-y-auto lg:p-1 lg:col-start-2 lg:row-start-1">
          <Card>
            <CardHeader title="Key dates" />
            <DescriptionList
              items={[
                {
                  term: "Last date to apply",
                  value: row.application_end ? (
                    <span className="flex flex-wrap items-center gap-x-2">
                      <SheetDate value={row.application_end} className="font-medium" />
                      <Deadline days={days} date={row.application_end} />
                    </span>
                  ) : null,
                  emptyText: "Not stated in the notice",
                },
                { term: "Applications open", value: row.application_start && <SheetDate value={row.application_start} /> },
                { term: "Last date to pay the fee", value: row.fee_last_date && <SheetDate value={row.fee_last_date} /> },
                { term: "Exam", value: row.exam_date && <SheetDate value={row.exam_date} /> },
                { term: "You applied", value: row.applied_date && <SheetDate value={row.applied_date} /> },
                { term: "Application number", value: row.application_no },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Fees and pay" />
            <DescriptionList
              items={[
                { term: "Your fee", value: row.fee_for_me, emptyText: "Not stated in the notice" },
                { term: "Pay", value: row.pay },
                { term: "Vacancies", value: vacancies > 0 ? formatCount(vacancies) : row.vacancies },
                { term: "How to apply", value: row.application_mode && row.application_mode !== "unknown" ? humanize(row.application_mode) : null },
                { term: "Your age on the cut-off date", value: row.age_on_cutoff },
                { term: "Relevance to you", value: row.relevance && `${row.relevance} of 100` },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Links" />
            {webUrl(row.notification_url, row.apply_url, row.official_url, row.listing_url) ? (
              <ul className="flex flex-col gap-2 text-body">
                {(
                  [
                    [row.notification_url, "Official notice"],
                    [row.apply_url, "Apply page"],
                    [row.official_url, "Official site"],
                    [row.listing_url !== row.notification_url ? row.listing_url : "", "Listing"],
                  ] as const
                ).map(([href, label]) =>
                  href ? (
                    <li key={label}>
                      <ExtLink href={href}>{label}</ExtLink>
                    </li>
                  ) : null,
                )}
              </ul>
            ) : (
              <p className="text-body text-fg-muted">No links were found for this notice.</p>
            )}
          </Card>
        </aside>

        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
          <Card as="section" id="criteria" className="scroll-mt-20">
            <CardHeader title="Eligibility, criterion by criterion" description={result ? "Checked against the saved notice and your current details." : undefined} />
            {result ? (
              result.posts.length ? (
                <div className="space-y-6">
                  {result.posts.map((p, i) => (
                    <PostCriteria key={`${p.post}-${i}`} post={p} />
                  ))}
                </div>
              ) : (
                <p className="text-body text-fg-muted">No posts were found in the notice.</p>
              )
            ) : (
              <p className="text-body text-fg-muted">{govt ? "The notice hasn't been read yet." : "profile/govt.yaml is missing, so eligibility can't be checked."}</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Application kit" description="Eligibility, dates, documents to upload and every form value from your profile, in one Google Doc." />
            <div className="flex flex-wrap items-center gap-2">
              {webUrl(row.kit_link) && (
                <a href={row.kit_link} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "secondary" })}>
                  <FolderOpen size={16} strokeWidth={1.75} aria-hidden="true" />
                  Open application kit
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              )}
              <form action={makeGovtKit}>
                {hidden}
                <SubmitButton icon={<FileText />} disabled={!notice || !govt} pendingLabel="Building…">
                  {row.kit_link ? "Rebuild kit" : "Build application kit"}
                </SubmitButton>
              </form>
              <form action={recheckGovt}>
                {hidden}
                <SubmitButton icon={<RefreshCw />} disabled={!notice || !govt} pendingLabel="Checking…">
                  Re-check eligibility
                </SubmitButton>
              </form>
              <form action={rereadGovt}>
                {hidden}
                <SubmitButton icon={<ScanText />} pendingLabel="Starting…">
                  Read the notice again
                </SubmitButton>
              </form>
            </div>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-small text-fg-muted">
              <li>Building the kit uses the saved notice and your profile, without AI.</li>
              <li>Re-checking uses the saved notice and your current profile/govt.yaml, without AI.</li>
              <li>Reading again downloads the official notice and copies out its requirements with Claude.</li>
            </ul>
          </Card>

          {notice && (notice.documents_required.length > 0 || notice.photo_signature_specs) && (
            <Card>
              <CardHeader title="Documents and specs" />
              {notice.documents_required.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-body wrap-anywhere">
                  {notice.documents_required.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
              <DescriptionList className={notice.documents_required.length ? "mt-3" : undefined} items={[{ term: "Photo and signature", value: notice.photo_signature_specs }]} />
            </Card>
          )}

          {notice && (notice.how_to_apply.length > 0 || notice.selection_process) && (
            <Card>
              <CardHeader title="How to apply and selection" />
              {notice.how_to_apply.length > 0 && (
                <ol className="list-decimal space-y-1 pl-5 text-body wrap-anywhere">
                  {notice.how_to_apply.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              )}
              <DescriptionList className={notice.how_to_apply.length ? "mt-3" : undefined} items={[{ term: "Selection", value: notice.selection_process }]} />
            </Card>
          )}

          <Card>
            <CardHeader title="Notes" />
            <form action={saveGovtNotes} className="space-y-3">
              {hidden}
              <Field label="Your notes on this notice" labelHidden>
                <Textarea key={row.notes} name="notes" rows={4} defaultValue={row.notes} />
              </Field>
              <SubmitButton>Save notes</SubmitButton>
            </form>
          </Card>

          <Card>
            <CardHeader
              title="Notice text"
              description={docText ? `${official ? "From the official notice" : "From the text that was used, not the official notice"} · ${formatCount(docText.length)} characters` : undefined}
              actions={docText ? <CopyButton text={docText} size="sm">Copy text</CopyButton> : undefined}
            />
            {docText ? (
              <details>
                <summary className="w-fit cursor-pointer rounded-sm text-body text-accent-text underline-offset-2 hover:underline">Show the text</summary>
                {/* Untrusted: only ever rendered as text. */}
                <pre tabIndex={0} aria-label="Notice text" className="mt-3 max-h-96 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-small whitespace-pre-wrap wrap-anywhere">
                  {docText}
                </pre>
              </details>
            ) : (
              <p className="text-body text-fg-muted">No text was saved for this notice.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Activity" />
            <Timeline rows={events} />
          </Card>

          {(row.checked_by || row.date_found) && (
            <p className="text-small text-fg-subtle">
              {row.date_found && (
                <>
                  Found <DateText value={row.date_found} />
                </>
              )}
              {row.date_found && row.checked_by && " · "}
              {row.checked_by && `Read by ${row.checked_by}`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
