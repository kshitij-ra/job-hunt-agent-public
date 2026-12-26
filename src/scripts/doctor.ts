/**
 * npm run doctor
 *
 * Checks the whole setup and says exactly what's missing: config files,
 * profile placeholders, environment variables, Sheet access, LLM access,
 * the resume browser (hybrid template) and Drive access. Makes one tiny LLM call (to catch a retired model name or a
 * missing Claude Code login early).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadCompanies, loadConfig, loadGovtSources } from "../lib/config";
import { loadGovtProfile } from "../lib/govt/profile";
import { folderLink, rootFolder } from "../lib/drive";
import { env, loadEnv } from "../lib/env";
import { getLLM } from "../lib/llm";
import { closeBrowser, findBrowser, NO_BROWSER_MESSAGE } from "../lib/materials/browser";
import { renderPdf } from "../lib/materials/render";
import { SAMPLE_RESUME } from "../lib/materials/sample";
import { PROFILE_DIR } from "../lib/paths";
import { loadProfile } from "../lib/profile";
import { TABS, type TabName } from "../lib/schema";
import { Sheet, serviceAccountEmail } from "../lib/sheets";

let problems = 0;
const ok = (m: string) => console.log(`✅ ${m}`);
const warn = (m: string) => console.log(`⚠️  ${m}`);
const fail = (m: string) => {
  problems++;
  console.log(`❌ ${m}`);
};

async function check(name: string, fn: () => Promise<string | void> | string | void) {
  try {
    const msg = await fn();
    ok(msg ? `${name}: ${msg}` : name);
  } catch (e: any) {
    fail(`${name}: ${String(e.message ?? e).split("\n").slice(0, 4).join(" ")}`);
  }
}

async function main() {
  loadEnv();
  await check("config/config.yaml", () => `valid (apply threshold ${loadConfig().scoring.apply_threshold})`);
  await check("config/companies.yaml", () => `${loadCompanies().length} companies`);
  await check("profile/facts.yaml", () => {
    const p = loadProfile();
    return `${p.facts.employment.length} role(s), ${(p.totalMonths / 12).toFixed(1)} years total`;
  });
  for (const f of ["facts.yaml", "resume.md", "experience-bank.md", "answers-bank.md"]) {
    const todos = (readFileSync(join(PROFILE_DIR, f), "utf8").match(/TODO/g) ?? []).length;
    if (todos) warn(`profile/${f} still has ${todos} TODO placeholder(s) — scoring is only as good as your profile`);
  }

  if (loadConfig().govt.enabled) {
    await check("profile/govt.yaml", () => {
      const g = loadGovtProfile();
      if (!g) throw new Error("missing: government jobs need it (copy the sample and fill it in)");
      return `${g.category}, born ${g.date_of_birth}, domicile ${g.domicile_state}`;
    });
    await check("config/govt-sources.yaml", () => `${loadGovtSources().length} official page(s)`);
  }

  // Sheet
  if (!env("GOOGLE_SHEET_ID") || !env("GOOGLE_SERVICE_ACCOUNT_JSON")) fail("Sheet: set GOOGLE_SHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON (docs/setup-google.md §1-2)");
  else
    await check("Google Sheet", async () => {
      const sheet = new Sheet();
      const missing: string[] = [];
      for (const tab of Object.keys(TABS) as TabName[]) {
        try {
          const { headers } = await sheet.read(tab);
          const absent = TABS[tab].filter((c) => !headers.includes(c.name));
          if (absent.length) missing.push(`${tab} (missing ${absent.length} columns)`);
        } catch {
          missing.push(`${tab} (tab missing)`);
        }
      }
      if (missing.length) throw new Error(`run "npm run sheet:setup": ${missing.join(", ")}. Shared with ${serviceAccountEmail()}?`);
      return `all ${Object.keys(TABS).length} tabs ready`;
    });

  // LLM
  const provider = env("LLM_PROVIDER") ?? "claude-code";
  if (provider === "claude-code") {
    await check("Claude Code CLI", () => {
      const bin = env("CLAUDE_BIN") ?? "claude";
      const v = spawnSync(bin, ["--version"], { encoding: "utf8", windowsHide: true });
      if (v.error) throw new Error(`"${bin}" not found. Install Claude Code (https://code.claude.com/docs/en/setup) or set CLAUDE_BIN to its full path`);
      const st = spawnSync(bin, ["auth", "status"], { encoding: "utf8", windowsHide: true });
      let status: { loggedIn?: boolean; authMethod?: string } = {};
      try {
        status = JSON.parse(st.stdout);
      } catch {
        // older CLI without JSON status: the test call below still tells
      }
      if (status.loggedIn === false) throw new Error("not logged in: run `claude` and log in with your Claude subscription (or set CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token`)");
      if (env("ANTHROPIC_API_KEY")) warn("ANTHROPIC_API_KEY is set; it's ignored for claude-code (the subscription is used), but remove it if you don't need it");
      return `${v.stdout.trim()}${status.authMethod ? `, logged in (${status.authMethod})` : ""}`;
    });
  }
  await check(`LLM (${provider})`, async () => {
    const r = await getLLM().generateJSON({ system: "Reply with JSON only.", prompt: 'Return {"ok": true}.', schema: z.object({ ok: z.boolean() }), label: "doctor", maxOutputTokens: 2048 });
    return `responding (model ${r.model})`;
  });

  // Resume PDFs: the hybrid template needs a browser; print a sample to prove it.
  const { template, accent } = loadConfig().materials;
  if (template === "hybrid") {
    await check("Resume browser", async () => {
      const choice = findBrowser();
      if (!choice) throw new Error(NO_BROWSER_MESSAGE);
      const started = Date.now();
      const { pages } = await renderPdf(SAMPLE_RESUME, "hybrid", { accent });
      const where = choice.kind === "local" ? `${choice.source} (${choice.path})` : "serverless Chromium";
      return `${where} printed a ${pages}-page sample in ${((Date.now() - started) / 1000).toFixed(1)} s`;
    });
  }

  // Drive
  if (!env("GOOGLE_OAUTH_REFRESH_TOKEN")) warn("Drive: GOOGLE_OAUTH_REFRESH_TOKEN not set — needed for docs:sync and resumes. Run npm run google:auth");
  else await check("Google Drive", async () => `folder ${await folderLink(await rootFolder())}`);

  // Optional
  if (!env("ADZUNA_APP_ID")) warn("Adzuna: not configured (optional). Free key: https://developer.adzuna.com/signup");

  await closeBrowser();
  console.log(problems ? `\n${problems} problem(s) to fix.` : "\nAll good.");
  process.exit(problems ? 1 : 0);
}

main();
