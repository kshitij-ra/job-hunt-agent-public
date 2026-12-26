"use server";
/**
 * Every write the dashboard can make. Each action checks the session first,
 * writes by job id / column name, and logs changes to the history tab.
 * Feedback is shown via a ?msg= query parameter on the page we return to.
 */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireUser } from "@/auth";
import { getConfig, getExclusions, getGovtDoc, getGovtJob, getGovtJobs, getJob, getJobs, getSheet, getSkills, today } from "@/lib/dashboard/data";
import { addDays, myScoreValues, statusChangeValues } from "@/lib/dashboard/logic";
import { GEMINI_TEXT_MAX, learnedEntry } from "@/lib/github";
import { parseGeminiTable } from "@/lib/gemini-import";
import { appendToExperienceBank, onDemandConfigured, runOnDemand } from "@/lib/runner";
import { jobFolder } from "@/lib/drive";
import { loadResumeRecord, rerenderResume } from "@/lib/materials/index";
import type { ResumeRecord } from "@/lib/materials/model";
import { loadProfile } from "@/lib/profile";
import { GOVT_STATUSES, STATUSES, type GovtStatus, type Row, type Status } from "@/lib/schema";
import type { Exclusion } from "@/lib/filters";
import { checkNotice } from "@/lib/govt/eligibility";
import { writeKit } from "@/lib/govt/kit";
import { govtStatusValues } from "@/lib/govt/logic";
import { noticeValues, parseExtraction } from "@/lib/govt/pass";
import { loadGovtProfile } from "@/lib/govt/profile";
import { applySettings, commitMessage, SettingsError } from "@/lib/settings";
import { saveFailed } from "@/lib/ui/errors";
import { formatCount, plural } from "@/lib/ui/format";
import { bulkStatusMessage, excludedGroupsMessage, GONE, notSetUp, SCORE_ERROR, scoreMessage, statusMessage } from "@/lib/ui/messages";
import { readConfigText, saveConfigText, StaleSettingsError, type ConfigSource } from "@/lib/settings-store";
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (f: FormData, fallback: string) => str(f, "back") || fallback;

/** How the toast reads: ok (the default), warn (done with a caveat, or refused) or err (failed). */
type FlashTone = "ok" | "warn" | "err";

/**
 * Back to a page with a message. `FlashToast` shows it once and strips it from the URL; without JavaScript
 * the page prints it in a <noscript> note. `field` names the input an inline error belongs to (the page
 * reads it during this render; the client strips it along with the message).
 */
function go(path: string, msg: string, opts: { tone?: FlashTone; field?: string } = {}): never {
  const sep = path.includes("?") ? "&" : "?";
  const extra = (opts.tone && opts.tone !== "ok" ? `&tone=${opts.tone}` : "") + (opts.field ? `&field=${encodeURIComponent(opts.field)}` : "");
  redirect(`${path}${sep}msg=${encodeURIComponent(msg)}${extra}`);
}

/**
 * Runs an action's body. A failed write (the Sheet or Drive didn't answer) goes back to the page with an error
 * toast instead of replacing it with the error page. Redirects and a lost sign-in pass through.
 */
async function attempt(path: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof Error && e.message === "Not signed in") throw e;
    console.error(e);
    go(path, saveFailed(e), { tone: "err" });
  }
}

/**
 * Updates rows of `jobs` or `govt_jobs` and records each changed field in history, in one write to each
 * tab however many rows change. (A loop of single-row writes cost four Sheets round trips per row, so a
 * bulk Exclude of ten jobs sat silent for half a minute.)
 */
async function updateRows(tab: "jobs" | "govt_jobs", changes: { row: Row; values: Row }[], actor: string): Promise<void> {
  const now = new Date().toISOString();
  const updates: { key: string; values: Row }[] = [];
  const history: Row[] = [];
  for (const { row, values } of changes) {
    const changed = Object.entries(values).filter(([k, v]) => (row[k] ?? "") !== v);
    if (!changed.length) continue;
    updates.push({ key: row.id, values: { ...Object.fromEntries(changed), last_updated: now } });
    for (const [field, v] of changed) history.push({ ts: now, job_id: row.id, actor: `dashboard:${actor}`, field, old: row[field] ?? "", new: v });
  }
  if (!updates.length) return;
  const sheet = getSheet();
  await sheet.updateByKey(tab, updates);
  await sheet.append("history", history);
}

/** Updates one job and records each changed field in history. */
async function updateJob(id: string, values: Row, actor: string): Promise<Row> {
  const row = await getJob(id);
  if (!row) throw new Error(`job ${id} not found`);
  await updateRows("jobs", [{ row, values }], actor);
  return { ...row, ...values };
}

export async function setStatus(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const status = str(f, "status") as Status;
    if (!STATUSES.includes(status)) throw new Error("unknown status");
    const row = await getJob(id);
    if (!row) go("/jobs", GONE.job, { tone: "err" });
    const values = statusChangeValues(row, status, today(), getConfig().follow_up.days);
    if (status === "excluded") values.excluded_reason = str(f, "reason") || "excluded from dashboard";
    // The same "reason" box explains what the apply agent needs from you.
    if (status === "needs_me") values.needs_me_reason = str(f, "reason") || row.needs_me_reason || "see notes";
    else if (row.needs_me_reason && status !== "applying") values.needs_me_reason = "";
    await updateJob(id, values, user);
    revalidatePath("/", "layout");
    go(returnTo, statusMessage("job", status, values.follow_up_date ?? row.follow_up_date));
  });
}

export async function setMyScore(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const row = await getJob(id);
    if (!row) go("/jobs", GONE.job, { tone: "err" });
    let values: Row;
    try {
      values = myScoreValues(row, str(f, "my_score"));
    } catch {
      go(returnTo, SCORE_ERROR, { tone: "err", field: "my_score" });
    }
    await updateJob(id, values, user);
    revalidatePath("/", "layout");
    go(returnTo, scoreMessage(values.my_score));
  });
}

export async function saveNotes(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    await updateJob(id, { notes: str(f, "notes") }, user);
    revalidatePath(`/jobs/${id}`);
    go(returnTo, "Notes saved");
  });
}

export async function bulkAction(f: FormData) {
  const returnTo = back(f, "/jobs");
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const ids = f.getAll("ids").map(String).filter(Boolean);
    const action = str(f, "bulk");
    if (!ids.length) go(returnTo, "Select at least one job first", { tone: "warn" });
    const jobs = await getJobs();
    const selected = jobs.filter((r) => ids.includes(r.id));
    const now = new Date().toISOString();
    const sheet = getSheet();

    if (action === "generate") {
      if (!onDemandConfigured()) go(returnTo, notSetUp(`npm run materials -- --ids ${ids.join(",")}`), { tone: "warn" });
      await sheet.updateByKey("jobs", ids.map((id) => ({ key: id, values: { materials_status: "queued", last_updated: now } })));
      await runOnDemand("materials", ids);
      revalidatePath("/", "layout");
      go(returnTo, `Generating materials for ${plural(ids.length, "job")}. They'll appear here in a few minutes`);
    }
    if (action === "rescore") {
      if (!onDemandConfigured()) go(returnTo, notSetUp(`npm run score -- --ids ${ids.join(",")}`), { tone: "warn" });
      await runOnDemand("rescore", ids);
      go(returnTo, `Re-scoring ${plural(ids.length, "job")}`);
    }
    if (action === "exclude_company") {
      const companies = [...new Set(selected.map((r) => r.company))];
      const reason = str(f, "reason") || "excluded company (dashboard)";
      const already = new Set((await getExclusions()).filter((e) => e.type === "company").map((e) => e.value.toLowerCase()));
      await sheet.append("exclusions", companies.filter((c) => !already.has(c.toLowerCase())).map((c) => ({ type: "company", value: c, reason, added_date: today() })));
      const affected = jobs.filter((r) => companies.includes(r.company) && !["applied", "interview", "offer", "rejected", "excluded"].includes(r.status));
      await updateRows("jobs", affected.map((row) => ({ row, values: { status: "excluded", excluded_reason: `company excluded: ${reason}` } })), user);
      revalidatePath("/", "layout");
      go(returnTo, excludedGroupsMessage("job", companies, affected.length));
    }
    const statusMap: Record<string, Status> = { queue: "ready_to_apply", shortlist: "shortlisted", exclude: "excluded", applied: "applied" };
    const status = statusMap[action];
    if (!status) go(returnTo, "Choose an action first", { tone: "warn" });
    const changes = selected.map((row) => {
      const values = statusChangeValues(row, status, today(), getConfig().follow_up.days);
      if (status === "excluded") values.excluded_reason = str(f, "reason") || "excluded from dashboard";
      return { row, values };
    });
    await updateRows("jobs", changes, user);
    revalidatePath("/", "layout");
    go(returnTo, bulkStatusMessage("job", selected.length, status));
  });
}

/** Approve tailored materials; a shortlisted job moves into the apply queue. */
export async function approveMaterials(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}?tab=materials`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const row = await getJob(id);
    if (!row) go("/jobs", GONE.job, { tone: "err" });
    if (row.materials_status !== "ready" && row.materials_status !== "approved") go(returnTo, "Materials aren't ready yet", { tone: "warn" });
    if (row.truth_check.startsWith("flagged") && str(f, "confirm") !== "yes") go(returnTo, "Tick the box confirming you reviewed the flagged claims", { tone: "warn" });
    const values: Row = { materials_status: "approved" };
    if (["shortlisted", "prep_first", "new"].includes(row.status)) values.status = "ready_to_apply";
    await updateJob(id, values, user);
    revalidatePath("/", "layout");
    go(returnTo, "Materials approved. The job is in the apply queue");
  });
}

export async function regenerate(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}?tab=materials`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const instructions = str(f, "instructions");
    if (!onDemandConfigured()) go(returnTo, notSetUp(`npm run materials -- --ids ${id} --instructions "${instructions}"`), { tone: "warn" });
    await updateJob(id, { materials_status: "queued" }, user);
    await runOnDemand("materials", [id], instructions);
    revalidatePath(`/jobs/${id}`);
    go(returnTo, "Generating materials. Refresh in 2 to 3 minutes");
  });
}

/** Saves hand edits to the tailored resume and re-renders PDF/DOCX right here (no AI). */
export async function saveResumeEdits(f: FormData) {
  const returnTo = back(f, `/jobs/${str(f, "id")}?tab=materials`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const row = await getJob(id);
    if (!row) go("/jobs", GONE.job, { tone: "err" });
    const folder = await jobFolder({ id, company: row.company, title: row.title });
    const record = (await loadResumeRecord(folder)) as ResumeRecord | null;
    if (!record) go(returnTo, "There's no resume to edit yet. Generate materials first", { tone: "warn" });
    const t = structuredClone(record.tailored);
    t.headline = str(f, "headline") || t.headline;
    t.summary = str(f, "summary") || t.summary;
    for (const e of t.experience) e.bullets = e.bullets.map((b, i) => ({ ...b, text: str(f, `exp.${e.employer_id}.${i}`) })).filter((b) => b.text);
    for (const p of t.projects) p.bullets = p.bullets.map((b, i) => ({ ...b, text: str(f, `proj.${p.entry_id}.${i}`) })).filter((b) => b.text);
    t.skills = str(f, "skills")
      .split("\n")
      .map((l) => l.match(/^\s*([^:]+):\s*(.+)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => ({ category: m[1].trim(), items: m[2].split(",").map((s) => s.trim()).filter(Boolean) }));
    const edited: ResumeRecord = { ...record, tailored: t, version: record.version + 1, instructions: `${record.instructions}${record.instructions ? " | " : ""}hand-edited` };
    const values = await rerenderResume({ profile: loadProfile(), cfg: getConfig() }, row, edited);
    await updateJob(id, values, user);
    revalidatePath(`/jobs/${id}`);
    go(returnTo, `Resume saved and re-exported. ATS check ${values.resume_ats_score}; truth check ${values.truth_check}`, values.truth_check === "pass" ? {} : { tone: "warn" });
  });
}

export async function markSkillLearned(f: FormData) {
  const returnTo = back(f, "/skills");
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const skill = str(f, "skill");
    const evidence = str(f, "evidence");
    const link = str(f, "link");
    if (!evidence) go(returnTo, "Describe what you built. One sentence is enough.", { tone: "err", field: "evidence" });
    const sheet = getSheet();
    await sheet.updateByKey("skills", [{ key: skill, values: { status: "learned", evidence: link ? `${evidence} (${link})` : evidence, date_learned: today() } }], "skill");
    const row = (await getSkills()).find((s) => s.skill === skill);
    const ids = (row?.job_ids ?? "").split(",").filter(Boolean);
    if (!onDemandConfigured()) {
      revalidatePath("/skills");
      go(returnTo, `Marked ${skill} as learned. On-demand runs aren't set up here, so add it to profile/experience-bank.md yourself, then run npm run score -- --ids ${ids.join(",")}`, { tone: "warn" });
    }
    const where = await appendToExperienceBank(learnedEntry(skill, evidence, link, today()), `experience bank: learned ${skill} (via dashboard, ${user})`);
    if (ids.length) await runOnDemand("rescore", ids);
    revalidatePath("/skills");
    go(returnTo, `Marked ${skill} as learned. It's in your experience bank${where === "local" ? " on this PC (commit it if you also use GitHub Actions)" : ""}, and ${plural(ids.length, "job")} will be re-scored`);
  });
}

export async function setSkillStatus(f: FormData) {
  const returnTo = back(f, "/skills");
  await attempt(returnTo, async () => {
    await requireUser();
    const skill = str(f, "skill");
    const status = str(f, "status");
    await getSheet().updateByKey("skills", [{ key: skill, values: { status } }], "skill");
    revalidatePath("/skills");
    go(returnTo, status === "learning" ? `Learning ${skill}` : `${skill} moved back to To learn`);
  });
}

/** Sends Gemini's pasted table to the importer (on-demand workflow, or a local process). */
export async function importGemini(f: FormData) {
  await attempt("/gemini", async () => {
    await requireUser();
    const text = String(f.get("table") ?? "").trim();
    const dryRun = f.get("dry") === "on";
    if (!text) go("/gemini", "Paste Gemini's table first", { tone: "warn" });
    if (text.length > GEMINI_TEXT_MAX) go("/gemini", `That's ${formatCount(text.length)} characters; the limit is ${formatCount(GEMINI_TEXT_MAX)}. Paste fewer rows`, { tone: "warn" });
    const rows = parseGeminiTable(text).length;
    if (!rows) go("/gemini", "Couldn't find a table with Role, Company and Link columns. Paste the whole table, including its header row", { tone: "warn" });
    if (!onDemandConfigured()) go("/gemini", notSetUp("npm run import:gemini -- --file <table file>"), { tone: "warn" });
    await runOnDemand("gemini", [], "", { text, dryRun });
    go("/gemini", `Checking ${plural(rows, "row")}${dryRun ? " (preview only; nothing is added)" : ""}. The result is in the run log within a few minutes`);
  });
}

export async function addExclusion(f: FormData) {
  await attempt("/settings", async () => {
    await requireUser();
    const type = str(f, "type");
    const value = str(f, "value");
    if (!["company", "keyword", "title", "location"].includes(type) || !value) go("/settings", "Choose a type and enter a value.", { tone: "err", field: "value" });
    const existing = await getExclusions();
    if (existing.some((e) => e.type === type && e.value.toLowerCase() === value.toLowerCase())) go("/settings", `${value} is already excluded`, { tone: "warn" });
    await getSheet().append("exclusions", [{ type, value, reason: str(f, "reason"), added_date: today() }]);
    revalidatePath("/settings");
    go("/settings", `Future searches will skip ${value}`);
  });
}

/**
 * Saves the Settings form to config/config.yaml: one commit on GitHub (Actions
 * and Vercel use it from there), or the local file without GitHub. The form
 * carries the version it was built from, so a save never overwrites a newer file.
 */
export async function saveSettings(f: FormData) {
  const user = await requireUser();
  const form: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (typeof v === "string") form[k] = v;
  const stale = "The settings changed since you opened this page (another save, or an edit on GitHub). Nothing was saved; check the values and save again";
  // Work out the message first; redirect (which throws) only outside the try.
  let msg: string;
  let tone: FlashTone = "ok";
  try {
    const cur = await readConfigText();
    if (cur.version !== form.version) (msg = stale), (tone = "err");
    else {
      const result = applySettings(cur.text, form);
      if (!result.changes.length) (msg = "Nothing changed"), (tone = "warn");
      else {
        const source: ConfigSource = await saveConfigText(result.text, cur.version, commitMessage(result.changes, user));
        const list = result.changes.map((c) => `${c.label} ${c.from} → ${c.to}`).join("; ");
        msg =
          source === "github"
            ? `Saved to GitHub: ${list}. Runs on GitHub Actions use it from now on; other dashboard pages catch up after the next deploy (about 2 minutes on Vercel; on your PC, pull and restart)`
            : `Saved to config/config.yaml: ${list}. The next run uses it; restart the dashboard to see it on other pages`;
      }
    }
  } catch (e: any) {
    tone = "err";
    msg = e instanceof SettingsError ? e.message : e instanceof StaleSettingsError ? stale : `Not saved: ${e.message}`;
  }
  revalidatePath("/settings");
  go("/settings", msg, { tone });
}

export async function removeExclusion(f: FormData) {
  await attempt("/settings", async () => {
    await requireUser();
    await getSheet().deleteByKey("exclusions", [{ column: "value", value: str(f, "value") }]);
    revalidatePath("/settings");
    go("/settings", `Removed ${str(f, "value")}. Future searches include it again`);
  });
}

export async function markFollowedUp(f: FormData) {
  const returnTo = back(f, "/followups");
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const row = await getJob(id);
    if (!row) go("/jobs", GONE.job, { tone: "err" });
    const count = Number(row.follow_up_count || 0) + 1;
    await updateJob(id, { follow_up_count: String(count), follow_up_date: addDays(today(), getConfig().follow_up.days), notes: `${row.notes ? row.notes + "\n" : ""}${today()}: followed up (#${count})` }, user);
    revalidatePath("/", "layout");
    go(returnTo, "Follow-up logged");
  });
}

// ---------------------------------------------------------------- government jobs
/** Updates one govt_jobs row and records each changed field in history. */
async function updateGovt(id: string, values: Row, actor: string): Promise<Row> {
  const row = await getGovtJob(id);
  if (!row) throw new Error(`govt job ${id} not found`);
  await updateRows("govt_jobs", [{ row, values }], actor);
  return { ...row, ...values };
}

export async function setGovtStatus(f: FormData) {
  const returnTo = back(f, `/govt/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const status = str(f, "status") as GovtStatus;
    if (!(GOVT_STATUSES as readonly string[]).includes(status)) throw new Error("unknown status");
    const row = await getGovtJob(id);
    if (!row) go("/govt", GONE.govt, { tone: "err" });
    await updateGovt(id, govtStatusValues(row, status, today(), { reason: str(f, "reason"), applicationNo: str(f, "application_no") }), user);
    revalidatePath("/", "layout");
    go(returnTo, statusMessage("govt", status));
  });
}

export async function saveGovtNotes(f: FormData) {
  const returnTo = back(f, `/govt/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    await updateGovt(id, { notes: str(f, "notes") }, user);
    revalidatePath(`/govt/${id}`);
    go(returnTo, "Notes saved");
  });
}

/** Builds (or rebuilds) the application kit Doc right here: no AI involved. */
export async function makeGovtKit(f: FormData) {
  const returnTo = back(f, `/govt/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const [row, doc] = await Promise.all([getGovtJob(id), getGovtDoc(id)]);
    const notice = parseExtraction(doc?.extraction_json ?? "");
    const govt = loadGovtProfile();
    if (!row || !notice || !govt) go(returnTo, !govt ? "profile/govt.yaml is missing" : "This notice hasn't been read yet. Read the notice first", { tone: "warn" });
    const link = await writeKit(row, notice, govt, loadProfile(), doc?.doc_text ?? "", today());
    await updateGovt(id, { kit_link: link }, user);
    revalidatePath(`/govt/${id}`);
    go(returnTo, "Application kit ready");
  });
}

/** Re-computes eligibility from the stored extraction (e.g. after editing govt.yaml). No AI. */
async function recheckOne(id: string, user: string, exclusions: Exclusion[]): Promise<boolean> {
  const [row, doc] = await Promise.all([getGovtJob(id), getGovtDoc(id)]);
  const notice = parseExtraction(doc?.extraction_json ?? "");
  const govt = loadGovtProfile();
  if (!row || !notice || !govt) return false;
  const official = row.doc_status === "fetched" || row.doc_status === "mirror";
  const result = checkNotice(notice, govt, loadProfile(), official ? (doc?.doc_text ?? "") : "", { haveOfficialText: official, today: today() });
  await updateGovt(id, noticeValues(row, notice, result, getConfig().govt, exclusions), user);
  return true;
}

export async function govtBulk(f: FormData) {
  const returnTo = back(f, "/govt");
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const ids = f.getAll("ids").map(String).filter(Boolean);
    const action = str(f, "bulk");
    if (!ids.length) go(returnTo, "Select at least one notice first", { tone: "warn" });
    const rows = (await getGovtJobs()).filter((r) => ids.includes(r.id));
    if (action === "recheck") {
      const exclusions = (await getExclusions()) as unknown as Exclusion[];
      let n = 0;
      for (const id of ids) if (await recheckOne(id, user, exclusions)) n++;
      revalidatePath("/", "layout");
      go(returnTo, `Checked eligibility again for ${plural(n, "notice")}`);
    }
    if (action === "reread") {
      if (!onDemandConfigured()) go(returnTo, notSetUp(`npm run govt -- --ids ${ids.join(",")}`), { tone: "warn" });
      await runOnDemand("govt", ids);
      go(returnTo, `Reading ${plural(ids.length, "notice")} again. Refresh in a few minutes`);
    }
    if (action === "exclude_org") {
      const orgs = [...new Set(rows.map((r) => r.organization).filter(Boolean))];
      const already = new Set((await getExclusions()).filter((e) => e.type === "company").map((e) => e.value.toLowerCase()));
      await getSheet().append("exclusions", orgs.filter((o) => !already.has(o.toLowerCase())).map((o) => ({ type: "company", value: o, reason: str(f, "reason") || "excluded organization (dashboard)", added_date: today() })));
      const affected = (await getGovtJobs()).filter((r) => orgs.includes(r.organization) && ["new", "shortlisted", ""].includes(r.status));
      await updateRows("govt_jobs", affected.map((row) => ({ row, values: { status: "excluded", excluded_reason: "excluded organization" } })), user);
      revalidatePath("/", "layout");
      go(returnTo, excludedGroupsMessage("govt", orgs, affected.length), orgs.length ? {} : { tone: "warn" });
    }
    const map: Record<string, GovtStatus> = { shortlist: "shortlisted", ready: "ready_to_apply", exclude: "excluded", applied: "applied" };
    const status = map[action];
    if (!status) go(returnTo, "Choose an action first", { tone: "warn" });
    await updateRows("govt_jobs", rows.map((row) => ({ row, values: govtStatusValues(row, status, today(), { reason: str(f, "reason") }) })), user);
    revalidatePath("/", "layout");
    go(returnTo, bulkStatusMessage("govt", rows.length, status));
  });
}

export async function recheckGovt(f: FormData) {
  const returnTo = back(f, `/govt/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    const user = await requireUser();
    const id = str(f, "id");
    const ok = await recheckOne(id, user, (await getExclusions()) as unknown as Exclusion[]);
    revalidatePath(`/govt/${id}`);
    go(returnTo, ok ? "Eligibility checked again from the saved notice" : "Nothing to check yet. Read the notice first", ok ? {} : { tone: "warn" });
  });
}

export async function rereadGovt(f: FormData) {
  const returnTo = back(f, `/govt/${str(f, "id")}`);
  await attempt(returnTo, async () => {
    await requireUser();
    const id = str(f, "id");
    if (!onDemandConfigured()) go(returnTo, notSetUp(`npm run govt -- --ids ${id}`), { tone: "warn" });
    await runOnDemand("govt", [id]);
    go(returnTo, "Reading the official notice again. Refresh in a few minutes");
  });
}

/** List density (compact or comfortable), kept in a cookie so the server renders it. */
export async function setDensity(f: FormData) {
  await requireUser();
  (await cookies()).set("density", str(f, "density") === "compact" ? "compact" : "comfortable", { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true });
  redirect(back(f, "/jobs"));
}
