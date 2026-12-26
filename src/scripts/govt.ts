/**
 * npm run govt     government jobs only: discover → read official notices → eligibility → kits
 *
 * Flags:
 *   --no-discover      only check notices already in the sheet
 *   --no-check         only discover (no LLM calls)
 *   --no-kits          skip application kits
 *   --ids g_a,g_b      (re)read these notices
 *   --recheck          re-compute eligibility from stored extractions (after editing
 *                      profile/govt.yaml); no downloads, no LLM
 *   --limit N          max notices read by the LLM (default govt.max_checks_per_run)
 *   --listings N       max listing pages opened (default govt.max_listings_per_run)
 *
 * Runs as part of `npm run daily` too (skip there with --no-govt).
 * Tip: run it from a computer in India if official sites refuse GitHub's servers.
 */
import { loadConfig } from "../lib/config";
import { env, loadEnv } from "../lib/env";
import type { Exclusion } from "../lib/filters";
import { govtPass } from "../lib/govt/pass";
import { loadGovtProfile } from "../lib/govt/profile";
import { getLLM } from "../lib/llm";
import { loadProfile } from "../lib/profile";
import { Sheet } from "../lib/sheets";
import { withPipelineLock } from "../lib/lock";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  loadEnv();
  const cfg = loadConfig();
  const govt = loadGovtProfile();
  if (!govt) throw new Error("profile/govt.yaml is missing; copy the sample and fill it in");
  const sheet = new Sheet();
  const exclusions = (await sheet.read("exclusions")).rows.filter((r) => r.type && r.value) as unknown as Exclusion[];
  const recheck = flag("--recheck");
  const needLlm = !recheck && !flag("--no-check");
  const started = new Date().toISOString();
  const r = await govtPass({
    sheet, cfg, profile: loadProfile(), govt, exclusions, llm: needLlm ? getLLM() : null,
    opts: {
      discover: !flag("--no-discover") && !opt("--ids"),
      check: !flag("--no-check"),
      kits: !flag("--no-kits"),
      recheckOnly: recheck,
      ids: opt("--ids")?.split(",").map((s) => s.trim()).filter(Boolean),
      maxChecks: opt("--limit") ? Number(opt("--limit")) : undefined,
      maxListings: opt("--listings") ? Number(opt("--listings")) : undefined,
      actor: env("ACTOR") ?? "pipeline",
    },
  });
  await sheet.append("runs", [{ run_id: `govt_${started.replace(/[-:T]/g, "").slice(0, 14)}`, started, finished: new Date().toISOString(), found_by: env("FOUND_BY") ?? "pipeline", govt_new: String(r.added), govt_checked: String(r.checked), errors: r.errors.join(" | ").slice(0, 5000) }]);
  console.log(`Govt: ${r.added} added, ${r.checked} checked, ${r.kits} kit(s).`);
  if (r.errors.length) console.warn(`\n${r.errors.length} warning(s):\n- ${r.errors.join("\n- ")}`);
}

withPipelineLock("govt", main).catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
