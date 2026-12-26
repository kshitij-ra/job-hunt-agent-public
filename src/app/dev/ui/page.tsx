/**
 * /dev/ui: the component catalogue. Every shared component
 * with its variants and states, in light and dark side by side, on demo, worst-case, empty or single-row data (`?data=`).
 *
 * Gating: outside production it is open; in production it is a 404 unless the
 * dashboard runs with sign-in off (AUTH_DISABLED, which is never honoured on
 * Vercel) and the URL has `?dev=1`. Not linked from the nav.
 */
import { notFound, redirect } from "next/navigation";
import { authDisabled } from "@/auth";
import { Callout } from "@/components/ui/callout";
import { PageHeader } from "@/components/ui/page-header";
import { getConfig } from "@/lib/dashboard/data";
import { withParams, type Params } from "@/lib/ui/filters";
import type { Row } from "@/lib/schema";
import { buildWorstCase } from "../../../../test/fixtures/ui-worst-case";
import { Buttons, DataViews, Display, Feedback, Forms, Layout, Overlays, TablesDemo, type DemoActions, type DemoData } from "./sections";

export const metadata = { title: "Components" };

const MODES = ["demo", "worst", "one", "empty"] as const;
type Mode = (typeof MODES)[number];

// Server actions the demos submit to. Each ends in a redirect with a message, so the toast and its <noscript> fallback show up too.
const back = (msg: string, tone?: string) => redirect(`/dev/ui?dev=1${tone ? `&tone=${tone}` : ""}&msg=${encodeURIComponent(msg)}`);
async function slow() {
  "use server";
  await new Promise((r) => setTimeout(r, 1500));
  back("Saved after a short pause");
}
async function confirmed(f: FormData) {
  "use server";
  back(`Excluded. Reason: ${String(f.get("reason") ?? "") || "none given"}`, "warn");
}
async function bulk(f: FormData) {
  "use server";
  back(`${f.getAll("ids").length} rows selected; action: ${String(f.get("bulk") ?? "none")}`);
}
async function menuPick(f: FormData) {
  "use server";
  back(`Menu item chosen: ${String(f.get("pick") ?? "")}`);
}

function pick(mode: Mode, all: Row[]): Row[] {
  if (mode === "empty") return [];
  if (mode === "one") return [all[12]];
  // The worst-case fixture overwrites its first rows with break-ui cases (long titles, empty fields, markup); "demo" skips them.
  if (mode === "demo") return all.slice(12, 22);
  return all.slice(0, 40);
}

export default async function DevUi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (process.env.NODE_ENV === "production" && !(authDisabled && sp.dev === "1")) notFound();

  const mode: Mode = (MODES as readonly string[]).includes(sp.data ?? "") ? (sp.data as Mode) : "demo";
  const world = buildWorstCase({ now: new Date() });
  const cfg = getConfig();
  const data: DemoData = {
    mode,
    jobs: pick(mode, world.jobs),
    allJobs: world.jobs,
    history: mode === "empty" ? [] : world.history.slice(0, mode === "one" ? 2 : 30),
    thresholds: { apply: cfg.scoring.apply_threshold, shortlist: cfg.scoring.shortlist_threshold },
    sp: sp as Params,
  };
  const actions: DemoActions = { slow, confirmed, bulk, menuPick };
  // ?only=filters renders one section (handy for a screenshot or a quick look).
  const show = (id: string) => !sp.only || sp.only === id;
  const link = (data: Mode) => withParams("/dev/ui", { ...sp, data, dev: "1" });

  return (
    <div className="space-y-10">
      {sp.msg && (
        <noscript>
          <Callout role="status">{sp.msg}</Callout>
        </noscript>
      )}
      <PageHeader
        title="Components"
        description="Every shared component, in light and dark. Dev only."
        actions={
          <nav aria-label="Demo data" className="flex flex-wrap gap-1">
            {MODES.map((m) => (
              <a key={m} href={link(m)} aria-current={m === mode ? "true" : undefined} className={m === mode ? "rounded-md bg-surface-3 px-2.5 py-1 text-small font-medium" : "rounded-md px-2.5 py-1 text-small text-fg-muted hover:bg-surface-2"}>
                {m === "demo" ? "Demo" : m === "worst" ? "Worst case" : m === "one" ? "One" : "Empty"}
              </a>
            ))}
          </nav>
        }
      />
      {show("buttons") && <Buttons actions={actions} />}
      {show("forms") && <Forms />}
      {show("badges") && <Display data={data} />}
      {show("layout") && <Layout data={data} />}
      {show("feedback") && <Feedback data={data} />}
      {show("overlays") && <Overlays actions={actions} />}
      {show("tables") && <TablesDemo data={data} actions={actions} />}
      {show("filters") && <DataViews data={data} />}
    </div>
  );
}
