import { FileInput } from "lucide-react";
import type { Metadata } from "next";
import { importGemini } from "@/app/actions";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { DateText } from "@/components/ui/date-text";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox, Field, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { getRuns } from "@/lib/dashboard/data";
import { GEMINI_TEXT_MAX } from "@/lib/github";
import { onDemandConfigured, runsLocally } from "@/lib/runner";
import { formatCount, plural } from "@/lib/ui/format";

export const metadata: Metadata = { title: "Add from Gemini" };

export default async function AddFromGemini({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const runs = (await getRuns()).filter((r) => (r.errors ?? "").startsWith("import:gemini")).slice(-5).reverse();
  const ready = onDemandConfigured();

  return (
    <div className="space-y-6">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader title="Add from Gemini" description="Paste the table Gemini returned. Each posting is checked on the company's own job board, and only real matches become jobs." />

      {!ready && (
        <Callout tone="warning" title="On-demand runs aren't set up here">
          Checking the table needs {process.env.VERCEL ? "GITHUB_TOKEN and GITHUB_REPO in Vercel's environment variables" : "RUNNER=local, or GITHUB_TOKEN and GITHUB_REPO, in .env"}. Or save the table to a file and run{" "}
          <code className="font-mono wrap-anywhere">npm run import:gemini -- --file table.md</code> on your PC.
        </Callout>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <form action={importGemini} className="space-y-4">
            <Field label="Gemini's table" hint={`Include the header row. Up to ${formatCount(GEMINI_TEXT_MAX)} characters.`}>
              <Textarea name="table" rows={12} required spellCheck={false} className="font-mono" placeholder="| Source | Role | Company | Location | Exp Level | CTC / Estimate | Link |" />
            </Field>
            <Checkbox name="dry" label="Preview only: show what would be added, and add nothing" />
            <div>
              <SubmitButton variant="primary" disabled={!ready} pendingLabel="Starting…">
                Check and add jobs
              </SubmitButton>
            </div>
          </form>
        </Card>
        <Card>
          <CardHeader title="What gets checked" />
          <ul className="list-disc space-y-2 pl-5 text-body text-fg-muted">
            <li>Search pages, reposts on other sites and links shared by several jobs are rejected.</li>
            <li>For the rest, the real posting is read and must match the company and the title.</li>
            <li>New jobs are scored by the next daily run.</li>
            <li>Gemini&apos;s pay figures are never used for CTC. They&apos;re kept in the job&apos;s notes, marked unverified.</li>
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Recent imports" description={`The full report of each one is in its run log (${runsLocally() ? ".cache/logs on this PC" : "the run on GitHub Actions"}).`} />
        {runs.length ? (
          <ul className="divide-y divide-border">
            {runs.map((r) => (
              <li key={r.run_id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <DateText value={r.started} format="datetime" className="text-body font-medium tabular-nums" />
                  <span className="text-body text-fg-muted tabular-nums">
                    {plural(Number(r.fetched) || 0, "row")} · {formatCount(Number(r.new_jobs) || 0)} added · {plural(Number(r.duplicates) || 0, "duplicate")}
                  </span>
                </div>
                <p className="text-small wrap-anywhere text-fg-muted">{(r.errors ?? "").replace(/^import:gemini [^|]*\|\s*/, "")}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={FileInput} title="No imports yet.">
            Each import shows here with how many jobs it added.
          </EmptyState>
        )}
      </Card>
    </div>
  );
}
