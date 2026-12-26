import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parse } from "yaml";
import { saveSettings, setDensity } from "@/app/actions";
import { ThemeToggle } from "@/components/app-shell/theme-toggle";
import { Connections, type Connection } from "@/components/settings/connections";
import { Exclusions } from "@/components/settings/exclusions";
import { SettingField } from "@/components/settings/setting-field";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/description-list";
import { ExtLink } from "@/components/ui/ext-link";
import { PageHeader } from "@/components/ui/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import { ConfigSchema, type Config } from "@/lib/config";
import { getExclusions } from "@/lib/dashboard/data";
import { env } from "@/lib/env";
import { onDemandConfigured, runsLocally } from "@/lib/runner";
import { fieldName, seenName, SETTING_GROUPS, SOURCE_PREFIX, sourceList } from "@/lib/settings";
import { readConfigText } from "@/lib/settings-store";
import { cn } from "@/lib/ui/cn";
import { sourceLabel } from "@/lib/ui/labels";
import { humanize } from "@/lib/ui/status";
import pkg from "../../../package.json";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

const SECTIONS = [
  ["pipeline", "Daily run"],
  ["exclusions", "Exclusions"],
  ["connections", "Connections"],
  ["appearance", "Appearance"],
  ["about", "About"],
] as const;

const DOCS = [
  ["docs/README.md", "How it works"],
  ["docs/run-on-your-pc.md", "Run it on your PC"],
  ["docs/govt-jobs.md", "Government jobs"],
  ["rubric.md", "Scoring rubric"],
] as const;

/** "mon, thu" reads "Mon, Thu". */
const daysLabel = (days: string) => days.split(", ").map(humanize).join(", ");

const GROUP_GRID: Record<string, string> = { automatic: "gap-5", search: "gap-5 md:grid-cols-2" };

export default async function Settings({ searchParams }: { searchParams: Promise<{ msg?: string; field?: string }> }) {
  const { msg, field } = await searchParams;
  const exclusions = await getExclusions();
  const density = (await cookies()).get("density")?.value === "compact" ? "compact" : "comfortable";
  let loaded: { cfg: Config; version: string; source: string } | null = null;
  let loadError = "";
  try {
    const cur = await readConfigText();
    loaded = { cfg: ConfigSchema.parse(parse(cur.text)), version: cur.version, source: cur.source };
  } catch (e: any) {
    loadError = e.message;
  }
  const cfg = loaded?.cfg;

  const onVercel = !!process.env.VERCEL;
  const where = onVercel ? "Set it in Vercel under Settings, Environment Variables, then redeploy." : "Add it to .env, then restart npm run app.";
  const connections: Connection[] = [
    { name: "Google Sheet", ok: !!env("GOOGLE_SHEET_ID") && !!env("GOOGLE_SERVICE_ACCOUNT_JSON"), detail: "Every job, status and note is kept there.", vars: "GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON" },
    {
      name: "Google Drive",
      ok: !!env("GOOGLE_OAUTH_REFRESH_TOKEN"),
      detail: "Stores resumes, cover letters and application kits, and re-exports edited resumes.",
      vars: "GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET and GOOGLE_OAUTH_REFRESH_TOKEN",
    },
    {
      name: "On-demand runs",
      ok: onDemandConfigured(),
      detail: `Generating materials, re-scoring, reading notices and marking skills as learned. They run ${runsLocally() ? "on this PC" : "on GitHub Actions"}.`,
      // On Vercel there is no PC to run on, so only the GitHub settings help.
      vars: onVercel ? "GITHUB_TOKEN and GITHUB_REPO" : "RUNNER=local, or GITHUB_TOKEN and GITHUB_REPO",
    },
    {
      name: "Saving settings to GitHub",
      ok: loaded ? loaded.source === "github" : !!env("GITHUB_TOKEN") && !!env("GITHUB_REPO"),
      detail: "Settings saved here reach the runs on GitHub Actions. Without it, they're saved to config/config.yaml on this PC only.",
      vars: "GITHUB_TOKEN (Contents: read and write) and GITHUB_REPO",
    },
  ];
  const repo = env("GITHUB_REPO");

  return (
    <div className="space-y-6">
      {msg && (
        <noscript>
          <Callout role="status">{msg}</Callout>
        </noscript>
      )}
      <PageHeader title="Settings" />
      <nav aria-label="Settings sections">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-6 items-center rounded-sm text-accent-text underline-offset-2 hover:underline pointer-coarse:min-h-11">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section id="pipeline" aria-label="Daily run settings" className="scroll-mt-20">
        {loaded && cfg ? (
          // Keyed by the file's version: after a save the fields start again from the saved values.
          <form key={loaded.version} action={saveSettings} className="space-y-4">
            <input type="hidden" name="version" value={loaded.version} />
            <p className="text-body text-fg-muted">
              {loaded.source === "github"
                ? "These are the values in config/config.yaml on GitHub, which the daily run uses. Saving makes one commit there."
                : "These are the values in config/config.yaml on this PC. Saving writes that file."}
            </p>
            {SETTING_GROUPS.map((g) => (
              <Card key={g.id}>
                <CardHeader title={g.title} description={g.intro} />
                <div className={cn("grid grid-cols-[minmax(0,1fr)]", GROUP_GRID[g.id] ?? "gap-5 sm:grid-cols-2 lg:grid-cols-3")}>
                  {g.fields.map((f) => (
                    <SettingField key={f.path.join(".")} f={f} cfg={cfg} />
                  ))}
                </div>
              </Card>
            ))}
            <Card>
              <CardHeader title="Job sources" description="The daily run searches these by keyword. Company job boards (config/companies.yaml) are always scanned." />
              <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                {sourceList(cfg).map((s) => (
                  <div key={s.name} className="min-w-0">
                    <input type="hidden" name={seenName([SOURCE_PREFIX, s.name])} value="1" />
                    <Switch
                      name={fieldName([SOURCE_PREFIX, s.name])}
                      defaultChecked={s.enabled}
                      label={
                        <>
                          {sourceLabel(s.name)} <span className="ml-1 text-small font-normal text-fg-subtle">{daysLabel(s.days)}</span>
                        </>
                      }
                    />
                  </div>
                ))}
              </div>
            </Card>
            {/* Stays in view: the form is several screens long. */}
            <div className="sticky bottom-[calc(1rem+var(--tab-bar-height,0px))] z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-surface p-3 shadow-raised">
              <SubmitButton variant="primary">Save settings</SubmitButton>
              <p className="min-w-0 flex-1 basis-48 text-small text-fg-muted">Only what you changed is saved. If a value isn&apos;t valid, nothing is.</p>
            </div>
          </form>
        ) : (
          <Callout tone="danger" title="Couldn't load config/config.yaml">
            <span className="wrap-anywhere">{loadError}</span>
          </Callout>
        )}
      </section>

      <Exclusions rows={exclusions} configCompanies={cfg?.search.exclude_companies ?? []} error={field === "value" ? msg : undefined} />
      <Connections items={connections} where={where} />

      <Card as="section" id="appearance" className="scroll-mt-20">
        <CardHeader title="Appearance" />
        <div className="space-y-4">
          <SettingRow label="Theme" hint="System follows your device.">
            <ThemeToggle variant="labelled" />
          </SettingRow>
          <SettingRow label="List density" hint="Compact fits more rows on the screen.">
            <form action={setDensity} className="flex gap-2">
              <input type="hidden" name="back" value="/settings" />
              {(["comfortable", "compact"] as const).map((d) => (
                <SubmitButton key={d} name="density" value={d} variant={density === d ? "primary" : "secondary"} aria-pressed={density === d}>
                  {humanize(d)}
                </SubmitButton>
              ))}
            </form>
          </SettingRow>
        </div>
      </Card>

      <Card as="section" id="about" className="scroll-mt-20">
        <CardHeader title="About" />
        <DescriptionList
          layout="inline"
          items={[
            { term: "Version", value: pkg.version },
            { term: "Scoring rubric", value: cfg?.scoring.rubric_version },
            { term: "Runs on", value: onVercel ? "Vercel" : "This PC" },
            {
              term: "Documentation",
              value: repo ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {DOCS.map(([path, label]) => (
                    <li key={path}>
                      <ExtLink href={`https://github.com/${repo}/blob/main/${path}`}>{label}</ExtLink>
                    </li>
                  ))}
                </ul>
              ) : (
                "docs/README.md in the project folder"
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

function SettingRow({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <p className="text-body font-medium">{label}</p>
        <p className="text-small text-fg-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}
