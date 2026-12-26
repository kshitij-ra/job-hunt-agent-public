/**
 * Worst-case and scale data for the dashboard.
 *
 * Pure and deterministic: no network, no Sheet, no pipeline. It is used by
 * test/e2e/seed-worst.mjs (writes it into the fake Sheet and Drive) and
 * by the `/dev/ui` catalogue. Everything is made up; the domains are
 * example.com and the names are not real people or companies.
 */
import { ELIGIBILITY, GAP_TYPES, GOVT_LEVELS, GOVT_ROLE_CATEGORIES, GOVT_STATUSES, LIVENESS, REMOTE, SOURCES, STATUSES, type Row } from "../../src/lib/schema";
import type { ResumeRecord } from "../../src/lib/materials/model";

export interface WorstCase {
  jobs: Row[];
  jd: Row[];
  skills: Row[];
  exclusions: Row[];
  history: Row[];
  runs: Row[];
  govt_jobs: Row[];
  govt_docs: Row[];
  /** The job whose folder in fake Drive holds `resumeRecord`. */
  resumeJobId: string;
  resumeRecord: ResumeRecord;
}

const DAY = 86_400_000;
const ymd = (now: Date, offsetDays: number) => new Date(now.getTime() + offsetDays * DAY).toISOString().slice(0, 10);

/** Small deterministic PRNG so runs of the seed are identical. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const COMPANIES = ["Northwind Systems", "Globex Labs", "Initech Cloud", "Umbrella Data", "Hooli Payments", "Soylent Foods Tech", "Stark Robotics", "Wayne Logistics", "Wonka Commerce", "Acme Infrastructure", "Vandelay Industries", "Pied Piper AI"];
const TITLES = ["Backend Engineer", "Senior Software Engineer", "Platform Engineer", "Data Engineer", "Machine Learning Engineer", "Staff Engineer, Payments", "SRE", "Full Stack Developer", "AI Agent Engineer", "Security Engineer"];
const LOCATIONS = ["Bengaluru, India", "Pune, India", "Hyderabad, India", "Remote (India)", "Mumbai, India", "Gurugram, India", "Chennai, India"];
const SKILLS = ["go", "kafka", "kubernetes", "terraform", "rust", "graphql", "redis", "airflow", "spark", "typescript", "grpc", "elasticsearch", "snowflake", "dbt", "prometheus"];

const pick = <T,>(arr: readonly T[], i: number): T => arr[i % arr.length];

/** Which materials state makes sense for a job status. */
function materialsFor(status: string, i: number): string {
  if (status === "ready_to_apply" || status === "applying" || status === "applied" || status === "interview" || status === "offer") return i % 5 === 0 ? "ready" : "approved";
  if (status === "shortlisted") return pick(["ready", "queued", "generating", "failed", "none"], i);
  if (status === "prep_first" || status === "needs_me") return pick(["none", "ready"], i);
  return "none";
}

export interface WorstOptions {
  now?: Date;
  /** Extra synthetic jobs for performance checks (`seed scale` uses 1284). */
  extraJobs?: number;
}

export function buildWorstCase({ now = new Date(), extraJobs = 0 }: WorstOptions = {}): WorstCase {
  const rand = rng(42);
  const stamp = now.toISOString();
  const jobs: Row[] = [];
  const jd: Row[] = [];
  const history: Row[] = [];

  const jobRow = (id: string, i: number, over: Row = {}): Row => {
    const status = over.status ?? pick(STATUSES, i);
    const score = Math.round(35 + rand() * 60);
    const scored = status !== "new" || i % 3 === 0;
    const gaps = pick([[], ["go (quick_learn)"], ["kafka (medium)", "rust (hard)"], ["terraform (quick_learn)", "grpc (medium)"]], i);
    const matched = [pick(SKILLS, i + 3), pick(SKILLS, i + 5), pick(SKILLS, i + 7)];
    const company = over.company ?? pick(COMPANIES, i);
    const title = over.title ?? `${pick(TITLES, i + 1)}${i % 7 === 0 ? ", " + pick(["Growth", "Infra", "Core", "Risk"], i) : ""}`;
    const materials = materialsFor(status, i);
    const applied = ["applied", "interview", "offer", "rejected"].includes(status);
    const row: Row = Object.fromEntries(
      [
        ["id", id],
        ["title", title],
        ["company", company],
        ["location", pick(LOCATIONS, i + 2)],
        ["remote", pick(REMOTE, i)],
        ["source", pick(SOURCES, i)],
        ["source_job_id", `src-${i}`],
        ["url", `https://jobs.example.com/${id}`],
        ["apply_url", `https://jobs.example.com/${id}/apply`],
        ["ats_type", pick(["greenhouse", "lever", "ashby", "workday"], i)],
        ["date_found", ymd(now, -(i % 40))],
        ["posted_date", ymd(now, -((i % 40) + 3))],
        ["deadline", i % 9 === 0 ? ymd(now, (i % 5) - 1) : ""],
        ["salary", i % 4 === 0 ? "INR 25-40 LPA" : ""],
        ["jd_quality", i % 6 === 0 ? "snippet" : "full"],
        ["prerank", (0.1 + rand() * 0.8).toFixed(2)],
        ["ai_score", scored ? String(score) : ""],
        ["my_score", i % 11 === 0 && scored ? String(Math.min(100, score + 10)) : ""],
        ["final_score", scored ? String(i % 11 === 0 ? Math.min(100, score + 10) : score) : ""],
        ["score_breakdown", scored ? `skills=${score} experience=${score - 5} role_fit=${score + 3} location_comp=70 growth=65` : ""],
        ["confidence", pick(["high", "medium", "low"], i)],
        ["eligibility", pick(ELIGIBILITY, i)],
        ["reasons", scored ? "Strong overlap on backend skills; the stack matches two of three critical requirements." : ""],
        ["why_apply", scored ? "Good fit for your backend and platform experience." : ""],
        ["matched_skills", scored ? matched.join("; ") : ""],
        ["missing_skills", gaps.join("; ")],
        ["quick_learn_skills", gaps.filter((g) => g.includes("quick_learn")).map((g) => g.split(" ")[0]).join("; ")],
        ["near_matches", i % 5 === 0 ? "Kubernetes: 10 months asked 12" : ""],
        ["red_flags", i % 8 === 0 ? "Posting is 60+ days old; on-call rota mentioned." : ""],
        ["salary_location_fit", scored ? "Within range; location fits." : ""],
        ["prep_needed", gaps.some((g) => g.includes("quick_learn")) ? "yes" : "no"],
        ["status", status],
        ["excluded_reason", status === "excluded" ? "Requires on-site presence abroad." : ""],
        ["materials_status", materials],
        ["resume_pdf_link", materials === "ready" || materials === "approved" ? `https://drive.example.com/f/${id}-pdf` : ""],
        ["resume_docx_link", materials === "ready" || materials === "approved" ? `https://drive.example.com/f/${id}-docx` : ""],
        ["resume_ats_score", materials === "ready" || materials === "approved" ? String(70 + (i % 30)) : ""],
        ["ats_missing_keywords", materials === "ready" ? "terraform; grpc" : ""],
        ["truth_check", materials === "ready" || materials === "approved" ? (i % 4 === 0 ? "flagged: 1 P1" : "pass") : ""],
        ["cover_letter_link", materials === "ready" || materials === "approved" ? `https://drive.example.com/f/${id}-cover` : ""],
        ["screening_answers_link", materials === "ready" || materials === "approved" ? `https://drive.example.com/f/${id}-qa` : ""],
        ["learning_plan_link", status === "prep_first" ? `https://drive.example.com/f/${id}-plan` : ""],
        ["drive_folder_link", materials !== "none" ? `https://drive.example.com/folders/${id}` : ""],
        ["liveness", pick(LIVENESS, i)],
        ["applied_date", applied ? ymd(now, -(10 + (i % 15))) : ""],
        ["follow_up_date", status === "applied" ? ymd(now, (i % 9) - 6) : ""],
        ["follow_up_count", status === "applied" ? String(i % 3) : ""],
        ["response_date", ["interview", "offer", "rejected"].includes(status) ? ymd(now, -(2 + (i % 6))) : ""],
        ["needs_me_reason", status === "needs_me" ? "The portal asks for a work-authorization PDF." : ""],
        ["notes", i % 10 === 0 ? "Referred by a friend; ask about the team size." : ""],
        ["found_by", pick(["pipeline", "claude", "gemini", "manual"], i)],
        ["scored_by", scored ? "claude-sonnet-fake" : ""],
        ["rubric_version", scored ? "1" : ""],
        ["last_updated", stamp],
      ].map(([k, v]) => [k, v as string]),
    );
    Object.assign(row, over);
    // Keep final_score consistent when a case overrides the scores.
    if ("ai_score" in over || "my_score" in over) row.final_score = over.my_score || over.ai_score || "";
    return row;
  };

  const addJob = (row: Row, jdText?: string) => {
    jobs.push(row);
    jd.push({ id: row.id, jd_text: jdText ?? `About the role\n\n${row.company} is hiring a ${row.title}.\n\nRequirements\n- 3+ years of backend experience\n- Go, Kafka or similar\n- Strong SQL\n\nNice to have\n- Kubernetes\n` });
  };

  // ---- 150 jobs: every status, materials state, gap type and liveness appears.
  for (let i = 0; i < 150; i++) addJob(jobRow(`j_w${String(i).padStart(4, "0")}`, i));

  // ---- break-ui catalogue: these overwrite the first rows' fields in place.
  const LONG = "Senior Principal Staff Distinguished Backend Platform Reliability and Developer Experience Engineer (Payments, Risk, Ledger and Reconciliation Infrastructure) - Fully Remote Within India or Hybrid in Bengaluru";
  const special: Row[] = [
    { title: LONG, location: "Bengaluru, Karnataka, India / Pune, Maharashtra, India / Hyderabad, Telangana, India / Remote within the Asia-Pacific region (UTC+5:30 to UTC+9)", company: "Northwind Systems International Holdings Private Limited" },
    { missing_skills: SKILLS.slice(0, 12).map((s, k) => `${s} (${GAP_TYPES[k % 3]})`).join("; "), quick_learn_skills: SKILLS.slice(0, 12).filter((_, k) => k % 3 === 0).join("; ") },
    { location: "", remote: "unknown", url: "", apply_url: "", ats_type: "", posted_date: "", deadline: "", salary: "", reasons: "", why_apply: "", matched_skills: "", missing_skills: "", quick_learn_skills: "", ai_score: "", final_score: "", score_breakdown: "", status: "new", materials_status: "none", liveness: "" },
    { ai_score: "0", final_score: "0", my_score: "", score_breakdown: "skills=0 experience=0 role_fit=0 location_comp=0 growth=0", status: "excluded", excluded_reason: "Not a software role." },
    { ai_score: "100", final_score: "100", my_score: "", score_breakdown: "skills=100 experience=100 role_fit=100 location_comp=100 growth=100", status: "shortlisted" },
    { posted_date: ymd(now, -400), date_found: ymd(now, -399), liveness: "closed" },
    { company: "X", title: "Q" },
    { title: "数据平台工程师", company: "数据科技有限公司", location: "上海，中国", status: "new" },
    { status: "needs_me", needs_me_reason: "The application portal needs a one-time code sent to your phone, and it also asks you to upload a scanned copy of your degree certificate in a format the agent cannot produce, so a person has to finish this one by hand today." },
    { status: "applied", applied_date: ymd(now, -30), follow_up_date: ymd(now, -20), follow_up_count: "3" },
    { title: 'Engineer <script>alert(1)</script> & "Quotes" 100% #1', company: "Fish & Chips <Ltd>", status: "new" },
  ];
  special.forEach((over, k) => Object.assign(jobs[k + 1], over));
  jd[1].jd_text = "Requirements\n" + SKILLS.map((s) => `- ${s}`).join("\n") + "\n\n" + "A very long paragraph without breaks. ".repeat(60);
  jd[11].jd_text = `Engineer <script>alert(1)</script> & "Quotes".\n\n${"x".repeat(220)}`;

  // ---- one job with a full resume record in fake Drive.
  const resumeJobId = "j_w_resume";
  addJob(
    jobRow(resumeJobId, 200, {
      company: "Rubrik Labs",
      title: "Senior IAM Engineer",
      status: "ready_to_apply",
      materials_status: "approved",
      ai_score: "88",
      final_score: "88",
      truth_check: "flagged: 1 P1",
      resume_ats_score: "84",
      resume_pdf_link: "https://drive.example.com/file/d/resume-pdf/view",
      resume_docx_link: "https://drive.example.com/f/resume-docx",
      cover_letter_link: "https://drive.example.com/f/cover",
      screening_answers_link: "https://drive.example.com/f/qa",
      drive_folder_link: "https://drive.example.com/folders/resume",
    }),
  );
  const resumeRecord: ResumeRecord = {
    job_id: resumeJobId,
    company: "Rubrik Labs",
    title: "Senior IAM Engineer",
    version: 2,
    generated_at: stamp,
    model: "claude-sonnet-fake",
    instructions: "",
    tailored: {
      jd_keywords: ["IAM", "OAuth", "SAML", "Go", "Kubernetes", "SCIM"],
      headline: "Backend engineer focused on identity and access",
      summary: "Engineer who builds and ships backend services, with hands-on work on authentication flows and access control.",
      experience: [
        { employer_id: "acme-corp", bullets: [{ text: "Built a token service handling 2M requests a day.", source_ids: ["acme.tokens"] }, { text: "Cut login latency by moving session checks to a cache.", source_ids: ["acme.sessions"] }] },
        { employer_id: "globex-labs", bullets: [{ text: "Wrote a SCIM provisioning connector for three internal apps.", source_ids: ["globex.scim"] }] },
      ],
      projects: [{ entry_id: "projects.sso-demo", bullets: [{ text: "SSO demo with OAuth and SAML for a campus portal.", source_ids: ["projects.sso-demo"] }] }],
      skills: [{ category: "Languages", items: ["Go", "TypeScript", "SQL"] }, { category: "Platform", items: ["Kubernetes", "Postgres", "Redis"] }],
      stretch_notes: ["The SCIM bullet says three apps; confirm the number before sending."],
    },
    truth: { pass: false, issues: [{ severity: "P1", type: "unsupported_number", where: "experience.globex-labs.0", claim: "three internal apps", detail: "The experience bank says 'a few apps'; the number isn't stated." }] },
    ats: {
      score: 84,
      pages: 1,
      keyword_coverage: 71,
      matched: ["IAM", "OAuth", "Go"],
      missing: ["SAML", "SCIM"],
      checks: [{ name: "Single column", ok: true, detail: "" }, { name: "Standard headings", ok: true, detail: "" }, { name: "Contact details in the body", ok: false, detail: "Phone is in the header only." }],
    },
    doc: {
      name: "Sample Candidate",
      headline: "Backend engineer focused on identity and access",
      contact_line: "Pune, India  |  candidate@example.com",
      summary: "Engineer who builds and ships backend services, with hands-on work on authentication flows and access control.",
      experience: [
        { title: "Backend Engineer", employer: "Acme Corp", location: "Pune, India", dates: "Jan 2024 – Present", bullets: ["Built a token service handling 2M requests a day.", "Cut login latency by moving session checks to a cache."] },
        { title: "Software Engineer", employer: "Globex Labs", location: "Remote", dates: "Jun 2022 – Dec 2023", bullets: ["Wrote a SCIM provisioning connector for three internal apps."] },
      ],
      projects: [{ name: "SSO demo", link: "example.com/sso", bullets: ["SSO demo with OAuth and SAML for a campus portal."] }],
      education: [{ line: "B.Tech Computer Science — Example Institute", detail: "Pune, India", dates: "2018 – 2022" }],
      certifications: [],
      skills: [{ category: "Languages", items: "Go, TypeScript, SQL" }, { category: "Platform", items: "Kubernetes, Postgres, Redis" }],
    },
  };

  // ---- optional synthetic bulk for performance checks.
  for (let k = 0; k < extraJobs; k++) {
    const i = 1000 + k;
    addJob(jobRow(`j_s${String(k).padStart(5, "0")}`, i, k === 0 ? { company: "Rubrik", title: "IAM Engineer" } : {}), "Short synthetic description.");
  }

  // ---- history: a few entries per interesting job.
  for (let k = 0; k < 40; k++) {
    const j = jobs[k * 3];
    history.push({ ts: new Date(now.getTime() - k * 3_600_000 * 5).toISOString(), job_id: j.id, actor: pick(["pipeline", "dashboard", "claude", "gemini", "manual"], k), field: "status", old: pick(STATUSES, k), new: j.status });
  }
  history.push({ ts: stamp, job_id: resumeJobId, actor: "dashboard", field: "notes", old: "", new: "Asked for a referral.\nFollowing up Monday." });

  // ---- skills in all three statuses.
  const skills: Row[] = SKILLS.map((s, k) => ({
    skill: s,
    gap_type: pick(GAP_TYPES, k),
    jobs_unlocked: String(1 + (k % 9)),
    avg_score_of_those_jobs: String(60 + k),
    status: pick(["to_learn", "learning", "learned"], k),
    evidence: k % 3 === 2 ? "Built a small service with it; repo at example.com/demo." : "",
    date_learned: k % 3 === 2 ? ymd(now, -k) : "",
    learning_plan_link: k % 2 === 0 ? `https://drive.example.com/f/plan-${s}` : "",
    job_ids: jobs.slice(k, k + 4).map((j) => j.id).join(","),
  }));

  // ---- exclusions.
  const exclusions: Row[] = [
    { type: "company", value: "Soylent Foods Tech", reason: "Too many layoffs", added_date: ymd(now, -12) },
    { type: "keyword", value: "unpaid", reason: "", added_date: ymd(now, -30) },
    { type: "title", value: "Intern", reason: "Looking for full-time", added_date: ymd(now, -2) },
    { type: "location", value: "On-site outside India", reason: "Not relocating", added_date: ymd(now, -45) },
  ];

  // ---- 30 runs over 30 days; one with a multi-line error.
  const runs: Row[] = Array.from({ length: 30 }, (_, k) => {
    const started = new Date(now.getTime() - (29 - k) * DAY + 3_600_000);
    const fetched = 400 + Math.round(rand() * 300);
    return {
      run_id: `run_${ymd(started, 0)}`,
      started: started.toISOString(),
      finished: new Date(started.getTime() + (4 + (k % 7)) * 60_000).toISOString(),
      found_by: "pipeline",
      fetched: String(fetched),
      by_source: `greenhouse=${Math.round(fetched * 0.5)} lever=${Math.round(fetched * 0.2)} ashby=${Math.round(fetched * 0.3)}`,
      passed_filters: String(Math.round(fetched * 0.15)),
      new_jobs: String(k % 6 === 0 ? 0 : 3 + (k % 9)),
      duplicates: String(Math.round(fetched * 0.1)),
      scored: String(k % 6 === 0 ? 0 : 3 + (k % 9)),
      closed: String(k % 4),
      govt_new: String(k % 3),
      govt_checked: String(k % 3),
      errors: k === 28 ? "scoring stopped: usage limit reached\n  at LlmUnavailableError (llm.ts:88)\n  retry after the limit resets | j_w0003 (Initech Cloud — Data Engineer): invalid JSON from the model" : k === 20 ? "board stripe-fake: HTTP 503" : "",
    };
  });

  // ---- 20 government notices.
  const govt_jobs: Row[] = [];
  const govt_docs: Row[] = [];
  const POSTS = Array.from({ length: 20 }, (_, k) => `Assistant Engineer (Grade ${k + 1}) - Computer Science and Information Technology`).join("; ");
  for (let k = 0; k < 20; k++) {
    const id = `g_w${String(k).padStart(3, "0")}`;
    // Deadlines: today, +1, +3, past, then spread.
    const end = k === 0 ? ymd(now, 0) : k === 1 ? ymd(now, 1) : k === 2 ? ymd(now, 3) : k === 3 ? ymd(now, -5) : ymd(now, 5 + k * 2);
    const docStatus = k === 4 ? "scanned" : k === 5 ? "unreachable" : k === 6 ? "pending" : k === 7 ? "no_link" : "fetched";
    const posts = k === 8 ? POSTS.slice(0, 900) : `Assistant Engineer (Computer Science)${k % 3 === 0 ? "; Junior Research Fellow" : ""}`;
    govt_jobs.push({
      id,
      title: k === 8 ? `Recruitment of ${POSTS.slice(0, 120)}` : `Recruitment of Engineers ${2026}/${k + 1}`,
      organization: k === 9 ? "Department of Science and Technology, Government of Example Pradesh Technical Education Board" : `Example Electronics Ltd ${k + 1}`,
      advt_no: `ADVT/${k + 1}/2026`,
      post_names: posts,
      level: pick(GOVT_LEVELS, k),
      state: k % 3 === 1 ? "Maharashtra" : "",
      role_category: pick(GOVT_ROLE_CATEGORIES, k),
      vacancies: k === 8 ? "1200" : String(5 + k * 3),
      relevance: String(40 + ((k * 7) % 60)),
      eligibility: pick(ELIGIBILITY, k),
      eligibility_reasons: "age: 23y 7m, within 21-28: pass; education: B.Tech CSE: pass; exam: GATE 2025 CS: pass",
      eligible_posts: "Assistant Engineer (yes)",
      age_on_cutoff: "23y 7m (as on 2026-10-01)",
      qualification_summary: "B.E./B.Tech in Computer Science",
      exam_required: k % 4 === 0 ? "GATE 2025/2026 CS" : "",
      application_start: ymd(now, -10),
      application_end: end,
      fee_last_date: end,
      exam_date: k % 2 ? ymd(now, 60) : "",
      fee_for_me: k % 5 === 0 ? "INR 0" : "INR 472",
      pay: "Level 7",
      application_mode: "online",
      source: pick(["freejobalert", "official", "manual", "gemini_web"], k),
      listing_url: `https://aggregator.example.com/post/${id}`,
      official_url: `https://careers.example.com/${k}`,
      notification_url: docStatus === "no_link" ? "" : `https://careers.example.com/${k}/notice.pdf`,
      apply_url: `https://careers.example.com/${k}/apply`,
      doc_status: docStatus,
      doc_attempts: docStatus === "unreachable" ? "3" : "1",
      status: pick(GOVT_STATUSES, k + (k > 9 ? 1 : 0)),
      excluded_reason: "",
      kit_link: k % 2 === 0 ? `https://drive.example.com/f/kit-${id}` : "",
      application_no: ["applied", "exam_scheduled", "selected"].includes(pick(GOVT_STATUSES, k + (k > 9 ? 1 : 0))) ? `REG-2026-${1000 + k}` : "",
      applied_date: "",
      needs_me_reason: "",
      notes: "",
      found_by: "pipeline",
      checked_by: "claude-sonnet-fake",
      date_found: ymd(now, -k),
      last_updated: stamp,
    });
    govt_docs.push({ id, doc_text: `OFFICIAL NOTICE ${id}\n\nApplications are invited for the posts listed below.\n${"Eligibility and duties paragraph. ".repeat(30)}`, extraction_json: "" });
  }
  // Statuses with no applied_date set above: fill those the status implies.
  for (const g of govt_jobs) if (["applied", "exam_scheduled", "selected"].includes(g.status)) g.applied_date = ymd(now, -3);
  for (const g of govt_jobs) if (g.status === "excluded") g.excluded_reason = "Not relevant to my field.";
  for (const g of govt_jobs) if (g.status === "needs_me") g.needs_me_reason = "The portal needs a photo in a specific size.";

  return { jobs, jd, skills, exclusions, history, runs, govt_jobs, govt_docs, resumeJobId, resumeRecord };
}
