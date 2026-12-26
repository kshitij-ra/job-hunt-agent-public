/**
 * The application kit for one government notice: a Google Doc with
 * everything needed to apply. It holds eligibility per criterion, dates, your
 * fee, the documents to upload (mapped to your scans), the official steps and
 * every form value pre-filled from your profile.
 *
 * Built deterministically from the stored extraction + profile (no LLM), so
 * it can be (re)generated anywhere, including from the dashboard.
 */
import { ensureFolder, rootFolder, upsertMarkdownDoc } from "../drive";
import type { Profile } from "../profile";
import type { Row } from "../schema";
import { checkNotice, type Verdict } from "./eligibility";
import type { Notice } from "./extract";
import type { GovtProfile } from "./profile";

const fmtMonth = (m: string) => (m === "present" ? "present" : new Date(`${m}-01T00:00:00Z`).toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }));
const icon: Record<Verdict, string> = { yes: "✅", maybe: "❓", no: "❌" };

function daysLeft(end: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return "";
  const d = Math.round((new Date(end).getTime() - new Date(today).getTime()) / 86_400_000);
  return d < 0 ? " (closed)" : d === 0 ? " (today!)" : ` (${d} day${d === 1 ? "" : "s"} left)`;
}

/** Maps a required document's description to one of your scans in govt.yaml. */
function scanFor(doc: string, g: GovtProfile): string {
  const d = doc.toLowerCase();
  const pick = (k: string) => (g.documents[k] ? `Drive: Job Hunt/Documents/${g.documents[k]}` : "");
  if (/photo/.test(d)) return pick("photo");
  if (/signature/.test(d)) return pick("signature");
  if (/10th|matric|class x\b|ssc|date of birth|birth/.test(d)) return pick("class_10_certificate");
  if (/12th|class xii|hsc|intermediate/.test(d)) return pick("class_12_certificate");
  if (/gate/.test(d)) return pick("gate_scorecard");
  if (/mark ?sheet|transcript/.test(d)) return pick("marksheets");
  if (/degree|graduat|b\.?\s?tech|b\.?\s?e\b|provisional/.test(d)) return pick("degree_certificate");
  if (/identity|id proof|aadhaar|pan|passport|voter/.test(d)) return pick("id_proof");
  return "";
}

export function kitMarkdown(row: Row, notice: Notice, g: GovtProfile, profile: Profile, docText: string, today: string): string {
  const result = checkNotice(notice, g, profile, docText, { haveOfficialText: row.doc_status === "fetched", today });
  const f = profile.facts;
  const best = result.best;
  const d = notice.dates;
  const lines: string[] = [];
  const title = `${best?.post ?? row.post_names} — ${notice.organization}`;
  lines.push(`# Application kit: ${title}`);
  lines.push(
    `> **The official notification is the only authority.** This kit was prepared automatically from it${row.doc_status === "fetched" ? "" : " — and the official notice could NOT be read automatically, so every item below is unverified"}. Read the notification before applying: ${row.notification_url || row.official_url || "(no official link found)"}`,
  );
  lines.push(
    "",
    `**Advertisement:** ${notice.advt_no || "—"} · **Apply by:** ${d.application_end || "see notice"}${daysLeft(d.application_end, today)} · **Fee for you (${g.category}${g.pwbd ? ", PwBD" : ""}):** ${result.feeForMe || "see notice"} · **Mode:** ${notice.application_mode}`,
    `**Apply at:** ${row.apply_url || notice.apply_url || row.official_url || "see notice"}`,
  );

  lines.push("", "## Your eligibility");
  for (const p of result.posts) {
    lines.push("", `### ${icon[p.verdict]} ${p.post} — ${p.verdict}`, "", "| Criterion | Result | Detail |", "|---|---|---|");
    for (const c of p.checks) lines.push(`| ${c.criterion} | ${icon[c.verdict]} | ${c.detail.replace(/\|/g, "/")} |`);
  }
  lines.push("", `Age on the cut-off date: ${best?.ageOnCutoff ?? "—"}.`);

  lines.push("", "## Important dates", `- Application opens: ${d.application_start || "—"}`, `- Last date to apply: ${d.application_end || "—"}`, `- Last date for fee: ${d.fee_last_date || "—"}`, `- Exam: ${d.exam_date || "—"}`);
  if (notice.fees.length) lines.push("", "## Fees", ...notice.fees.map((x) => `- ${x.category}: INR ${x.amount_inr}`));

  lines.push("", "## Documents to keep ready");
  for (const doc of notice.documents_required.length ? notice.documents_required : ["Photograph", "Signature"]) {
    const scan = scanFor(doc, g);
    lines.push(`- ${doc}${scan ? ` → ${scan}` : " → **NEEDS YOU**: no matching scan in govt.yaml"}`);
  }
  if (notice.photo_signature_specs) lines.push("", `**Photo / signature specs:** ${notice.photo_signature_specs}`);

  if (notice.how_to_apply.length) lines.push("", "## How to apply (from the notice)", ...notice.how_to_apply.map((s, i) => `${i + 1}. ${s}`));

  const sc = g.schooling;
  const grad = g.graduation;
  const prefill: [string, string][] = [
    ["Full name", f.name],
    ["Date of birth", g.date_of_birth],
    ["Gender", g.gender],
    ["Category", g.category],
    ["PwBD", g.pwbd ? "yes" : "no"],
    ["Ex-serviceman", g.ex_serviceman ? "yes" : "no"],
    ["Nationality", g.nationality],
    ["Domicile state", g.domicile_state],
    ...Object.entries(g.form_details).map(([k, v]) => [k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), v] as [string, string]),
    ["Class 10", sc.class_10 ? `${sc.class_10.board}, ${sc.class_10.year}, ${sc.class_10.percentage ?? "—"}%` : "—"],
    ["Class 12", sc.class_12 ? `${sc.class_12.board}, ${sc.class_12.year}, ${sc.class_12.percentage ?? "—"}%${sc.class_12.stream ? `, ${sc.class_12.stream}` : ""}` : "—"],
    ["Graduation", `${grad.degree} in ${grad.discipline}, ${grad.institution}${grad.university ? ` (${grad.university})` : ""}, ${grad.year}; CGPA ${grad.cgpa ?? "—"}${grad.percentage !== null ? `; ${grad.percentage}%` : ""}`],
    ...g.exams.map((e) => [`${e.name} ${e.year}`, `paper ${e.paper}${e.score !== null ? `, score ${e.score}` : ""}${e.all_india_rank !== null ? `, AIR ${e.all_india_rank}` : ""}`] as [string, string]),
    ...f.employment.map((e) => [`Experience: ${e.employer}`, `${e.title} (${e.type.replace("_", "-")}), ${fmtMonth(e.start)} – ${fmtMonth(e.end)}`] as [string, string]),
  ];
  lines.push("", "## Form values (from your profile — copy exactly)", "", "| Field | Value |", "|---|---|", ...prefill.map(([k, v]) => `| ${k} | ${String(v).replace(/\|/g, "/")} |`));

  lines.push(
    "",
    "## Before you submit",
    "- Check every field against your certificates. The declaration you sign is legally binding; a wrong entry can cancel your candidature, even after selection.",
    "- You log in, enter OTPs, solve CAPTCHAs, and pay the fee yourself.",
    "- Never enter anything not in your documents. If a question isn't covered here, stop and find out.",
    "- After submitting, save the confirmation page / PDF and record the application number in the dashboard.",
  );
  if (notice.selection_process) lines.push("", "## Selection process", notice.selection_process);
  return lines.join("\n");
}

/** Writes the kit to Drive: Job Hunt/Govt/<Organization> – <Post> (<id>)/Application kit. Returns the Doc link. */
export async function writeKit(row: Row, notice: Notice, g: GovtProfile, profile: Profile, docText: string, today: string): Promise<string> {
  const govt = await ensureFolder("Govt", await rootFolder());
  const name = `${notice.organization || row.organization} – ${(row.post_names || row.title).split(";")[0]}`.replace(/[\\/]/g, "-").slice(0, 90) + ` (${row.id})`;
  const folder = await ensureFolder(name, govt);
  return upsertMarkdownDoc(folder, `Application kit – ${notice.organization || row.organization}`, kitMarkdown(row, notice, g, profile, docText, today));
}
