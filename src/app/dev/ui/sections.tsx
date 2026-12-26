/** The sections of the /dev/ui catalogue. Server components; each demo renders twice, in a forced light and a forced dark panel. */
import { Archive, Bell, Download, FileText, MoreHorizontal, Plus, Search, Send, Star, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, EligibilityBadge, GapBadge, LivenessBadge, MaterialsBadge, StatusBadge, type BadgeProps } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { DateText } from "@/components/ui/date-text";
import { Deadline } from "@/components/ui/deadline";
import { DescriptionList } from "@/components/ui/description-list";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Diff } from "@/components/ui/diff";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, ExtLink } from "@/components/ui/ext-link";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { Kbd } from "@/components/ui/kbd";
import { Menu } from "@/components/ui/menu";
import { Meter } from "@/components/ui/meter";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { Popover } from "@/components/ui/popover";
import { ScoreBadge } from "@/components/ui/score-badge";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectAll, SelectionBar, SelectionProvider } from "@/components/ui/selection";
import { Skeleton } from "@/components/ui/skeleton";
import { SortHeader } from "@/components/ui/sort-header";
import { StatTile } from "@/components/ui/stat-tile";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TBody, Td, THead, Tr } from "@/components/ui/table";
import { TabNav } from "@/components/ui/tab-nav";
import { Timeline } from "@/components/ui/timeline";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/ui/cn";
import type { Row } from "@/lib/schema";
import type { Thresholds } from "@/lib/ui/bands";
import { activeFilterChips, clearFiltersHref, countActive, limitHref, statusCounts, withParams, type ChipSpec, type Params } from "@/lib/ui/filters";
import { relativeTime } from "@/lib/ui/format";
import { statusMeta, TONES } from "@/lib/ui/status";
import type { HistoryRow } from "@/lib/ui/timeline";

export interface DemoData {
  mode: "demo" | "worst" | "one" | "empty";
  jobs: Row[];
  allJobs: Row[];
  history: Row[];
  thresholds: Thresholds;
  sp: Params;
}

export interface DemoActions {
  slow: () => Promise<void>;
  confirmed: (f: FormData) => Promise<void>;
  bulk: (f: FormData) => Promise<void>;
  menuPick: (f: FormData) => Promise<void>;
}

type Theme = "light" | "dark";

/** A titled section whose body renders in a light panel and a dark panel. The theme is passed in, to keep landmark labels unique. */
function Demo({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: (t: Theme) => ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="space-y-3">
      <div>
        <h2 id={`${id}-h`} className="text-title">
          {title}
        </h2>
        {note && <p className="mt-1 max-w-3xl text-small wrap-break-word text-fg-muted">{note}</p>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
        {(["light", "dark"] as const).map((t) => (
          <div key={t} className={cn(t, "min-w-0 rounded-lg bg-bg p-4 text-fg ring-1 ring-border-strong")}>
            <p className="mb-3 text-caption text-fg-muted">{t === "light" ? "Light" : "Dark"}</p>
            <div className="space-y-4">{children(t)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const Row_ = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <p className="text-caption text-fg-muted">{label}</p>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);

// ------------------------------------------------------------------ buttons
export function Buttons({ actions }: { actions: DemoActions }) {
  const variants = ["primary", "secondary", "ghost", "danger", "link"] as const;
  return (
    <Demo id="buttons" title="Buttons" note="Hover, press (scale 0.97) and focus (Tab) are live. Submit the form to see the pending state: the label crossfades to a spinner with no width change.">
      {() => (
        <>
          {variants.map((v) => (
            <Row_ key={v} label={v}>
              <Button variant={v} size="sm">Small</Button>
              <Button variant={v}>Medium</Button>
              <Button variant={v} size="lg">Large</Button>
              <Button variant={v} icon={Plus}>With icon</Button>
              <Button variant={v} disabled>Disabled</Button>
            </Row_>
          ))}
          <Row_ label="Icon-only (label is the tooltip)">
            <Button iconOnly icon={Plus} aria-label="Add a company" size="sm" variant="ghost" />
            <Button iconOnly icon={Download} aria-label="Export CSV" variant="secondary" />
            <Button iconOnly icon={Trash2} aria-label="Remove" size="lg" variant="danger" />
          </Row_>
          <Row_ label="ButtonLink">
            <ButtonLink href="/dev/ui?dev=1" variant="primary">Primary link</ButtonLink>
            <ButtonLink href="/dev/ui?dev=1" icon={Search}>Secondary link</ButtonLink>
          </Row_>
          <Row_ label="SubmitButton">
            <form action={actions.slow} className="flex flex-wrap items-center gap-2">
              <SubmitButton variant="primary">Save</SubmitButton>
              <SubmitButton pendingLabel="Generating…" icon={<FileText />}>Generate materials</SubmitButton>
              <SubmitButton disabled>Disabled</SubmitButton>
            </form>
          </Row_>
        </>
      )}
    </Demo>
  );
}

// -------------------------------------------------------------------- forms
export function Forms() {
  return (
    <Demo id="forms" title="Form controls" note="Field wires the label, hint and error to the control. Native select and date inputs work without JavaScript.">
      {() => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company" hint="As it appears on the board.">
              <Input placeholder="Northwind Systems" />
            </Field>
            <Field label="Your score" error="Enter a number from 0 to 100, or leave it empty to use the AI score.">
              <Input defaultValue="140" inputMode="numeric" />
            </Field>
            <Field label="Status">
              <Select defaultValue="shortlisted">
                <option value="">Any status</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="excluded">Excluded</option>
              </Select>
            </Field>
            <Field label="Found from">
              <Input type="date" />
            </Field>
            <Field label="Disabled">
              <Input disabled defaultValue="Can't edit" />
            </Field>
            <Field label="Notes" hint="Saved with the job." className="sm:col-span-2">
              <Textarea defaultValue="Referred by a friend; ask about the team size." />
            </Field>
          </div>
          <Row_ label="Checkbox (label visible, hidden in a table row, checked, disabled)">
            <Checkbox label="Remember me" />
            <Checkbox label="Select Backend Engineer at Groww" labelHidden />
            <Checkbox label="Approved" defaultChecked />
            <Checkbox label="Unavailable" disabled />
          </Row_>
          <Row_ label="SearchInput (type, then use the clear button; press / elsewhere to focus it)">
            <form method="get" className="w-72 max-w-full">
              <SearchInput placeholder="Search title, company, skills" shortcut={false} />
            </form>
            <form method="get" className="w-72 max-w-full">
              <SearchInput defaultValue="platform engineer" label="Search with a value" shortcut={false} />
            </form>
          </Row_>
        </>
      )}
    </Demo>
  );
}

// ------------------------------------------------------------------ display
const TONE_VARIANTS: NonNullable<BadgeProps["variant"]>[] = ["tint", "outline", "dot"];

export function Display({ data }: { data: DemoData }) {
  const th = data.thresholds;
  const now = new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const statuses = ["new", "shortlisted", "prep_first", "ready_to_apply", "applying", "needs_me", "applied", "interview", "offer", "rejected", "excluded"];
  const govt = ["exam_scheduled", "selected", "missed"];
  return (
    <Demo id="badges" title="Badges, scores, deadlines and dates" note="Colour never carries meaning alone: every badge has text, most have an icon. Score bands follow the config thresholds.">
      {() => (
        <>
          <Row_ label="Job statuses">
            {statuses.map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </Row_>
          <Row_ label="Government statuses, and an unmapped value (humanized, never raw)">
            {govt.map((s) => (
              <StatusBadge key={s} status={s} kind="govt" />
            ))}
            <StatusBadge status="some_new_status" />
            <StatusBadge status="" />
          </Row_>
          <Row_ label="Eligibility">
            {["yes", "maybe", "no", ""].map((v) => (
              <EligibilityBadge key={v || "empty"} value={v} />
            ))}
          </Row_>
          <Row_ label="Gap type">
            {["quick_learn", "medium", "hard"].map((v) => (
              <GapBadge key={v} type={v} />
            ))}
          </Row_>
          <Row_ label="Materials">
            {["none", "queued", "generating", "ready", "approved", "failed"].map((v) => (
              <MaterialsBadge key={v} status={v} />
            ))}
          </Row_>
          <Row_ label="Liveness (only 'closed' shows)">
            <LivenessBadge value="closed" />
            <LivenessBadge value="live" />
            <LivenessBadge value="unknown" />
            <span className="text-small text-fg-subtle">(live and unknown render nothing)</span>
          </Row_>
          {TONE_VARIANTS.map((v) => (
            <Row_ key={v} label={`Badge, ${v}, every tone`}>
              {TONES.map((tone) => (
                <Badge key={tone} tone={tone} variant={v}>
                  {tone}
                </Badge>
              ))}
              <Badge size="sm" tone="info">Small</Badge>
            </Row_>
          ))}
          <Row_ label={`ScoreBadge (apply ≥ ${th.apply}, shortlist ≥ ${th.shortlist})`}>
            {[100, th.apply, th.apply - 1, th.shortlist, th.shortlist - 1, 0].map((s) => (
              <ScoreBadge key={s} score={s} thresholds={th} />
            ))}
            <ScoreBadge score={null} thresholds={th} />
            <ScoreBadge score={92} override={{ ai: 72 }} thresholds={th} />
            <ScoreBadge score={40} override={{ ai: null }} thresholds={th} />
          </Row_>
          <Row_ label="Deadline">
            {[0, 2, 3, 5, 7, 20, -1, -3, null].map((d) => (
              <Deadline key={String(d)} days={d} date={d === null ? undefined : new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10)} />
            ))}
          </Row_>
          <Row_ label="DateText: relative, date, datetime (hover for the full time)">
            <DateText value={ago(20_000)} />
            <DateText value={ago(12 * 60_000)} />
            <DateText value={ago(3 * 3_600_000)} />
            <DateText value={ago(30 * 3_600_000)} />
            <DateText value={ago(4 * 86_400_000)} />
            <DateText value={ago(40 * 86_400_000)} />
            <DateText value="2026-10-28" format="date" />
            <DateText value="2026-10-28T08:33:00Z" format="datetime" />
            <DateText value="not a date" />
            <DateText value="" />
          </Row_>
          <p className="text-small text-fg-muted">
            Relative time right now for a value 5 days old: {relativeTime(ago(5 * 86_400_000), now, "Asia/Kolkata")}. A blank value renders nothing (the last item above is empty on purpose).
          </p>
        </>
      )}
    </Demo>
  );
}

// ------------------------------------------------------------------- layout
const DIFF = [
  { value: "Built a token service for the platform team.\nCut login latency by moving session checks to a cache.\nWrote the on-call runbook.\nMentored two engineers.\nOwned the quarterly capacity plan.\nPresented at the engineering all-hands.\n" },
  { value: "Handled 2M requests a day.", added: true },
  { value: "\nOld wording about retries.", removed: true },
  { value: "\nLed the migration to the new gateway.\nDocumented the rollout.\nTrained support on the new flow.\nKept the old path alive for a month.\nRemoved it after the audit.\nClosed the tracking issue.\n" },
];

export function Layout({ data }: { data: DemoData }) {
  const dims = [
    ["Skills", 35, 82],
    ["Experience", 20, 74],
    ["Role fit", 20, 91],
    ["Location and pay", 15, 60],
    ["Growth", 10, 45],
  ] as const;
  const history: HistoryRow[] = data.history.map((h) => ({ ts: h.ts, actor: h.actor, field: h.field, old: h.old, new: h.new }));
  return (
    <Demo id="layout" title="Layout and display" note="Cards, headers, tiles, callouts, empty states, description lists, meters, diffs and timelines, with long and empty content.">
      {() => (
        <>
          <Card>
            <CardHeader title="Card with actions" description="One line of context under the title." actions={<Button size="sm" variant="ghost" icon={Plus}>Add</Button>} />
            <CardBody>
              <p className="text-body">Body text sits at 14 px. The footer carries secondary information.</p>
            </CardBody>
            <CardFooter>Scored by claude-haiku · rubric v1.0</CardFooter>
          </Card>
          <Card inset>
            <CardHeader title="Inset card (for a table)" />
            <p className="px-4 pb-4 text-small text-fg-muted md:px-5">Inset removes the padding and clips the corners.</p>
            <CardFooter>Footer in an inset card</CardFooter>
          </Card>

          <div className="space-y-6 rounded-lg ring-1 ring-border p-4">
            <PageHeader
              back={{ href: "/dev/ui?dev=1", label: "Back to Jobs" }}
              title="Senior Principal Staff Distinguished Backend Platform Reliability and Developer Experience Engineer (Payments, Risk, Ledger and Reconciliation Infrastructure)"
              count={{ shown: 12, total: 128400 }}
              description="A one-line description under a very long title, to check wrapping."
              meta={
                <>
                  <StatusBadge status="shortlisted" />
                  <ScoreBadge score={82} thresholds={data.thresholds} />
                  <MaterialsBadge status="ready" />
                </>
              }
              actions={
                <>
                  <Button variant="secondary">Exclude…</Button>
                  <Button variant="primary" icon={Send}>Open apply page</Button>
                </>
              }
             
            />
            <PageHeader title="Jobs" count={{ shown: 1, total: 1 }} description="Short title." />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatTile label="Jobs found" value={1284} context="12 today · 96 this week" delta={{ value: 96, period: "7d", better: "up" }} />
            <StatTile label="Six digits" value={128400} context="1,28,400 stays whole" />
            <StatTile label="Rejected" value={3} delta={{ value: 2, period: "7d", better: "down" }} />
            <StatTile label="Neutral delta" value={41} delta={{ value: -4, period: "7d" }} />
            <StatTile label="Response rate" value="—" context="No applications yet" />
            <StatTile label="Linked tile" value={18} context="Opens the list" href="/dev/ui?dev=1" />
          </div>

          <div className="space-y-2">
            {TONES.map((tone) => (
              <Callout key={tone} tone={tone} title={`${tone[0].toUpperCase()}${tone.slice(1)} callout`} action={tone === "attention" ? <Button size="sm">Open</Button> : undefined}>
                A short explanation of what to do next, long enough to wrap onto a second line on narrow screens.
              </Callout>
            ))}
            <Callout tone="success" role="status">Saved. (role=status, only for a note that appears after an action.)</Callout>
          </div>

          <Card inset>
            <EmptyState icon={Archive} title="No jobs yet." action={<ButtonLink href="/dev/ui?dev=1" variant="secondary">How to run it</ButtonLink>}>
              The daily run adds jobs from your company boards and Adzuna.
            </EmptyState>
          </Card>

          <Card>
            <CardHeader title="Description list" />
            <DescriptionList
              layout="grid"
              items={[
                { term: "Company", value: "Northwind Systems International Holdings Private Limited" },
                { term: "Location", value: "" },
                { term: "Salary", value: null },
                { term: "Red flags", value: "", emptyText: "No red flags" },
                { term: "Source", value: "Greenhouse" },
                { term: "Posted", value: <DateText value="2026-10-28" format="date" /> },
              ]}
            />
            <p className="mt-3 text-caption text-fg-muted">Location and Salary are empty, so their rows are left out; Red flags has emptyText.</p>
          </Card>

          <Card>
            <CardHeader title="Score breakdown" />
            <div className="space-y-3">
              {dims.map(([label, weight, value]) => (
                <Meter key={label} label={label} weight={weight} value={value} />
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Diff" description="Changed text, with a long unchanged run folded." />
            <Diff parts={DIFF} />
          </Card>

          <Card>
            <CardHeader title="Timeline" />
            <Timeline rows={history} emptyText="No changes yet." />
          </Card>

          <Row_ label="Skeleton (final shape of a stat tile and a table row)">
            <div className="grid w-full grid-cols-3 gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
            <Skeleton className="h-9 w-full" />
          </Row_>
          <Row_ label="Kbd, ExtLink, BackLink">
            <Kbd mod>K</Kbd>
            <Kbd>/</Kbd>
            <Kbd>Esc</Kbd>
            <ExtLink href="https://example.com/posting">Posting</ExtLink>
            <ExtLink href="">Empty href renders nothing</ExtLink>
            <ExtLink href="javascript:alert(1)">Unsafe address stays text</ExtLink>
            <BackLink href="/dev/ui?dev=1">Back to Jobs</BackLink>
          </Row_>
        </>
      )}
    </Demo>
  );
}

// ----------------------------------------------------------------- feedback
export function Feedback({ data }: { data: DemoData }) {
  const to = (msg: string, tone?: string) => withParams("/dev/ui", { ...data.sp, dev: "1", msg, tone });
  return (
    <Demo id="feedback" title="Toasts and tooltips" note="A toast is shown once from ?msg= (and ?tone=warn|err), then the URL is cleaned. Follow a link, then reload: it doesn't come back. Without JavaScript the page prints a note instead.">
      {() => (
        <>
          <Row_ label="Toasts (links to this page with a message)">
            <ButtonLink href={to("Moved to Ready to apply")} variant="secondary">Success</ButtonLink>
            <ButtonLink href={to("Select at least one job first", "warn")} variant="secondary">Warning</ButtonLink>
            <ButtonLink href={to("Couldn't save. The Google Sheet didn't respond. Try again", "err")} variant="secondary">Error</ButtonLink>
            <ButtonLink href={to("A long message: " + "Exclude Northwind Systems International and 13 other companies from future searches. ".repeat(2))} variant="secondary">Long</ButtonLink>
          </Row_>
          <Row_ label="Tooltip (hover or focus; 400 ms the first time, instant after)">
            <Tooltip label="Your score. AI scored 72."><Button variant="secondary" icon={Star}>Hover me</Button></Tooltip>
            <Button iconOnly icon={Bell} aria-label="Notifications (the label is the tooltip)" variant="ghost" />
          </Row_>
        </>
      )}
    </Demo>
  );
}

// ----------------------------------------------------------------- overlays
export function Overlays({ actions }: { actions: DemoActions }) {
  return (
    <Demo id="overlays" title="Dialog, confirm, menu and popover" note="Keyboard: Tab to a trigger, Enter to open, Esc to close; focus returns to the trigger. In the confirm dialog, focus starts on the cancel button.">
      {(t) => (
        <>
          <Row_ label="Dialog">
            <Dialog
              trigger={<Button>Open a dialog</Button>}
              title="Mark Kafka as learned"
              description="One honest sentence about what you built. It is added to your experience bank."
              footer={
                <>
                  <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                  <DialogClose render={<Button variant="primary" />}>Save</DialogClose>
                </>
              }
            >
              <Field label="What did you build?">
                <Textarea placeholder="Built a consumer that…" />
              </Field>
            </Dialog>
          </Row_>
          <Row_ label="ConfirmSubmit (danger, with a required reason; the form action echoes it in a toast)">
            <form action={actions.confirmed} className="flex flex-wrap gap-2">
              <ConfirmSubmit
                tone="danger"
                title="Exclude 2 companies?"
                description="Acme and Foo: 14 jobs will be marked excluded, and future searches will skip these companies. Undo it in Settings."
                confirmLabel="Exclude companies"
                cancelLabel="Keep them"
                reason={{ name: "reason", label: "Why are you excluding them?", required: true }}
                icon={<Trash2 />}
              >
                Exclude…
              </ConfirmSubmit>
              <ConfirmSubmit title="Regenerate approved materials?" description="Your approval is cleared. The job stays in the apply queue until you approve the new version." confirmLabel="Regenerate" cancelLabel="Keep current">
                Regenerate
              </ConfirmSubmit>
            </form>
          </Row_>
          <Row_ label="Menu (links and a form action; the action reads the item's name and value)">
            <form id={`menu-form-${t}`} action={actions.menuPick} />
            <Menu
              trigger={<Button iconOnly icon={MoreHorizontal} aria-label="Row actions" variant="ghost" />}
              sections={[
                { items: [{ label: "Open", href: "/dev/ui?dev=1", shortcut: "O" }, { label: "Copy link", form: `menu-form-${t}`, name: "pick", value: "copy" }] },
                { label: "Decide", items: [{ label: "Shortlist", icon: <Star />, form: `menu-form-${t}`, name: "pick", value: "shortlist" }, { label: "Unavailable", disabled: true }] },
                { items: [{ label: "Exclude…", icon: <Trash2 />, tone: "danger", form: `menu-form-${t}`, name: "pick", value: "exclude" }] },
              ]}
            />
            <Menu trigger={<Button icon={Archive}>More</Button>} align="start" sections={[{ items: [{ label: "Mark applied", href: "/dev/ui?dev=1" }, { label: "Re-score", href: "/dev/ui?dev=1" }] }]} />
          </Row_>
          <Row_ label="Popover (scales from its trigger)">
            <Popover trigger={<Button>Score details</Button>} title="How this was scored">
              <p className="text-body text-fg-muted">Computed in code from five weighted dimensions. The model never decides the number.</p>
            </Popover>
          </Row_>
        </>
      )}
    </Demo>
  );
}

// ------------------------------------------------------------------- tables
const daysTo = (iso: string) => (iso ? Math.round((Date.parse(iso) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000) : null);

export function TablesDemo({ data, actions }: { data: DemoData; actions: DemoActions }) {
  const sp = data.sp;
  const rows = data.jobs.slice(0, Number(sp.limit) > 0 ? Number(sp.limit) : data.jobs.length);
  const total = data.mode === "worst" ? data.allJobs.length : data.jobs.length;
  return (
    <Demo
      id="tables"
      title="Table, sorting, selection and pagination"
      note="Check boxes to raise the selection bar (the count is announced). 'Select all' acts on the rows on screen. Headers are links that set ?sort= and ?dir=; the second panel keeps its own selection."
    >
      {(t) => (
        <form id={`bulk-${t}`} action={actions.bulk}>
          <SelectionProvider>
            <Card inset>
              <Table caption={`Demo jobs (${t})`} density={sp.density === "compact" ? "compact" : "comfortable"}>
                <THead>
                  <Tr>
                    <th scope="col" className="w-10 border-b border-border bg-surface-2 p-0">
                      <SelectAll />
                    </th>
                    <SortHeader label="Score" sortKey="score" basePath="/dev/ui" params={{ ...sp, dev: "1" }} defaultSort="score" numeric />
                    <SortHeader label="Job" sortKey="title" basePath="/dev/ui" params={{ ...sp, dev: "1" }} firstDir="asc" />
                    <SortHeader label="Status" sortKey="status" basePath="/dev/ui" params={{ ...sp, dev: "1" }} />
                    <SortHeader label="Closes" sortKey="deadline" basePath="/dev/ui" params={{ ...sp, dev: "1" }} />
                    <SortHeader label="Found" sortKey="date" basePath="/dev/ui" params={{ ...sp, dev: "1" }} />
                  </Tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <Tr key={r.id}>
                      <Td className="w-10 p-0">
                        <Checkbox name="ids" value={r.id} label={`Select ${r.title} at ${r.company}`} labelHidden />
                      </Td>
                      <Td numeric>
                        <ScoreBadge score={r.final_score ? Number(r.final_score) : null} override={r.my_score ? { ai: r.ai_score ? Number(r.ai_score) : null } : undefined} thresholds={data.thresholds} />
                      </Td>
                      <Td className="max-w-sm min-w-56">
                        <span className="line-clamp-2 font-medium wrap-break-word">{r.title}</span>
                        <span className="block truncate text-small text-fg-muted" title={`${r.company} · ${r.location}`}>
                          {r.company}
                          {r.location ? ` · ${r.location}` : ""}
                        </span>
                      </Td>
                      <Td><StatusBadge status={r.status} /></Td>
                      <Td>{r.deadline ? <Deadline days={daysTo(r.deadline)} date={r.deadline} /> : <span className="text-small text-fg-subtle">No closing date</span>}</Td>
                      <Td className="whitespace-nowrap text-small text-fg-muted"><DateText value={r.date_found} /></Td>
                    </Tr>
                  ))}
                  {!rows.length && (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState icon={Search} title="No jobs match these filters.">Try removing a filter.</EmptyState>
                      </td>
                    </tr>
                  )}
                </TBody>
              </Table>
              <Pagination shown={rows.length} total={total} moreHref={limitHref("/dev/ui", { ...sp, dev: "1" }, rows.length + 100)} />
            </Card>
            <SelectionBar
              fallback={
                <div className="mt-3 flex gap-2">
                  <Select name="bulk" aria-label="Action for the selected rows">
                    <option value="shortlist">Shortlist</option>
                  </Select>
                  <Button type="submit">Run action</Button>
                </div>
              }
            >
              <Button type="submit" name="bulk" value="shortlist" variant="primary" size="sm">Shortlist</Button>
              <Button type="submit" name="bulk" value="generate" size="sm">Generate materials</Button>
              <Menu
                trigger={<Button size="sm" icon={MoreHorizontal}>More</Button>}
                align="start"
                side="top"
                sections={[
                  { items: [{ label: "Mark applied", form: `bulk-${t}`, name: "bulk", value: "applied" }] },
                ]}
              />
              <ConfirmSubmit size="sm" tone="danger" name="bulk" value="exclude" title="Exclude the selected jobs?" description="They'll be hidden from your lists. You can restore them from the Excluded view." confirmLabel="Exclude jobs" reason={{ name: "reason", label: "Reason", required: true }}>
                Exclude…
              </ConfirmSubmit>
            </SelectionBar>
          </SelectionProvider>
        </form>
      )}
    </Demo>
  );
}

// -------------------------------------------------------------- filters etc.
const CHIPS: Record<string, ChipSpec> = {
  status: { label: "Status", value: (v) => statusMeta("job", v).label },
  min: { label: "Score", chip: (v) => `Score ≥ ${v}` },
  company: { label: "Company" },
  remote: { label: "Work mode", value: (v) => v[0].toUpperCase() + v.slice(1) },
  q: { label: "Search", chip: (v) => `“${v}”` },
};
const MORE_KEYS = ["company", "remote"];

export function DataViews({ data }: { data: DemoData }) {
  const sp: Params = { ...data.sp, dev: "1" };
  const counts = statusCounts(data.allJobs.map((r) => ({ status: r.status })));
  const view = (status: string) => withParams("/dev/ui", sp, { status: status || undefined });
  const active = sp.status ?? "";
  const filterKeys = Object.keys(CHIPS);
  const chips = activeFilterChips(sp, CHIPS, "/dev/ui");
  return (
    <Demo
      id="filters"
      title="Filter bar, chips, segmented control and tabs"
      note="The filter bar is a GET form: the URL holds every filter. Try ?q=go&min=70&status=shortlisted&company=Acme&remote=remote to see chips. 'More filters' keeps its fields in the form while closed."
    >
      {(t) => (
        <>
          <FilterBar
            action="/dev/ui"
            hidden={{ dev: "1", data: sp.data }}
            views={
              <SegmentedControl
                label={`Status views (${t})`}
                items={[
                  { label: "Active", href: view("active"), count: counts.active, active: active === "active" },
                  { label: "Shortlisted", href: view("shortlisted"), count: counts.shortlisted ?? 0, active: active === "shortlisted" },
                  { label: "Prep first", href: view("prep_first"), count: counts.prep_first ?? 0, active: active === "prep_first" },
                  { label: "Ready", href: view("ready_to_apply"), count: counts.ready_to_apply ?? 0, active: active === "ready_to_apply" },
                  { label: "Applied", href: view("applied"), count: counts.applied ?? 0, active: active === "applied" },
                  { label: "Excluded", href: view("excluded"), count: counts.excluded ?? 0, active: active === "excluded" },
                  { label: "All", href: view(""), count: counts.all, active: !active },
                ]}
              />
            }
            search={{ defaultValue: sp.q, label: `Search jobs (${t})` }}
            primary={
              <Field label="Min score" className="w-24">
                <Input name="min" inputMode="numeric" defaultValue={sp.min} />
              </Field>
            }
            more={
              <>
                <Field label="Company">
                  <Input name="company" defaultValue={sp.company} />
                </Field>
                <Field label="Work mode">
                  <Select name="remote" defaultValue={sp.remote ?? ""}>
                    <option value="">Any work mode</option>
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                  </Select>
                </Field>
              </>
            }
            moreCount={countActive(sp, MORE_KEYS)}
            actions={<ButtonLink href="/api/export" variant="ghost" icon={Download}>Export CSV</ButtonLink>}
            chips={chips}
            clearHref={clearFiltersHref("/dev/ui", sp, filterKeys)}
          />
          <TabNav
            label={`Job sections (${t})`}
            items={[
              { label: "Overview", href: withParams("/dev/ui", sp, { tab: undefined }), active: !sp.tab || sp.tab === "overview" },
              { label: "Materials", href: withParams("/dev/ui", sp, { tab: "materials" }), active: sp.tab === "materials" },
              { label: "Job description", href: withParams("/dev/ui", sp, { tab: "description" }), active: sp.tab === "description" },
              { label: "Activity", href: withParams("/dev/ui", sp, { tab: "activity" }), active: sp.tab === "activity", count: 12 },
            ]}
          />
        </>
      )}
    </Demo>
  );
}
