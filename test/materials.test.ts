import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/lib/config";
import { parseExperienceBank } from "../src/lib/experience";
import type { LLM } from "../src/lib/llm";
import { atsCheck } from "../src/lib/materials/ats";
import { checkProse, coverLetterMarkdown, screeningMarkdown } from "../src/lib/materials/letters";
import { buildResumeDoc, docToText, fmtMonth, materialBaseName, type Tailored } from "../src/lib/materials/model";
import { pdfText, renderDocx, renderPdf } from "../src/lib/materials/render";
import { generateResume, masterFallback, projectNames, trimOnce } from "../src/lib/materials/resume";
import { applyEdits } from "../src/lib/materials/tailor";
import { dropFailing, numbersIn, truthCheck } from "../src/lib/materials/truth-check";
import { loadProfile } from "../src/lib/profile";
import type { JobPosting } from "../src/lib/sources/types";

const cfg = loadConfig();
// A frozen copy of the sample profile, so these tests still pass once profile/ holds your own data.
const profile = loadProfile(join(__dirname, "fixtures", "profile"), new Date("2026-10-27"));
const bank = parseExperienceBank(profile.experienceBank);

function tailored(over: Partial<Tailored> = {}): Tailored {
  return {
    jd_keywords: ["Python", "FastAPI", "PostgreSQL", "Kubernetes"],
    headline: "Backend Engineer | Python, FastAPI, PostgreSQL",
    summary: "Backend engineer with 1 year of experience building Python services on PostgreSQL and AWS.",
    experience: [
      { employer_id: "finlytics", bullets: [
        { text: "Designed and built a FastAPI + Celery reconciliation service matching ~120,000 transactions per day.", source_ids: ["finlytics.recon-service"] },
        { text: "Cut p95 latency from about 1.8 s to about 350 ms with composite indexes and 4 rewritten queries.", source_ids: ["finlytics.query-perf"] },
      ] },
      { employer_id: "cloudnest", bullets: [{ text: "Built a React + TypeScript monitoring dashboard used by 25+ support engineers.", source_ids: ["cloudnest.dashboard"] }] },
    ],
    projects: [{ entry_id: "projects.url-shortener", bullets: [{ text: "Wrote a Go URL shortener with Redis rate limiting.", source_ids: ["projects.url-shortener"] }] }],
    skills: [{ category: "Languages", items: ["Python", "Go", "SQL"] }, { category: "Backend", items: ["FastAPI", "Celery"] }],
    stretch_notes: [],
    ...over,
  };
}

describe("experience bank", () => {
  it("parses entries with ids, sections, ownership and bullets", () => {
    const recon = bank.find((e) => e.id === "finlytics.recon-service")!;
    expect(recon.section).toBe("finlytics");
    expect(recon.ownership).toContain("end to end");
    expect(recon.skills).toContain("FastAPI");
    expect(recon.bullets).toHaveLength(4);
    expect(bank.filter((e) => e.section === "projects").length).toBe(3);
  });
  it("profile counts full-time experience separately from internships", () => {
    expect(profile.totalMonths).toBe(14); // Sep 2025 - Oct 2026
    expect(profile.internshipMonths).toBe(6);
  });
});

describe("truth check", () => {
  it("passes a faithful resume", () => {
    const r = truthCheck({ tailored: tailored(), profile, bank });
    expect(r.issues.filter((i) => i.severity === "P0")).toEqual([]);
    expect(r.pass).toBe(true);
  });
  it("catches invented metrics, technologies, ids and employer mix-ups", () => {
    const t = tailored({
      experience: [
        { employer_id: "finlytics", bullets: [
          { text: "Cut latency by 73% using Kafka streams.", source_ids: ["finlytics.query-perf"] },
          { text: "Built dashboards for 25+ engineers.", source_ids: ["cloudnest.dashboard"] },
          { text: "Shipped features.", source_ids: [] },
        ] },
      ],
      skills: [{ category: "Cloud", items: ["Kubernetes", "AWS"] }],
    });
    const types = truthCheck({ tailored: t, profile, bank }).issues.filter((i) => i.severity === "P0").map((i) => `${i.type}:${i.claim}`);
    expect(types).toEqual(expect.arrayContaining(["invented_metric:73%", "invented_technology:kafka", "wrong_employer:Built dashboards for 25+ engineers.", "unsupported_claim:Shipped features.", "invented_technology:Kubernetes"]));
  });
  it("blocks inflated experience, leadership and seniority", () => {
    const t = tailored({
      headline: "Senior Backend Engineer",
      summary: "Backend engineer with 3+ years of experience.",
      experience: [{ employer_id: "finlytics", bullets: [{ text: "Led the webhook notifications project.", source_ids: ["finlytics.webhooks"] }] }],
    });
    const types = truthCheck({ tailored: t, profile, bank }).issues.map((i) => `${i.severity}:${i.type}`);
    expect(types).toEqual(expect.arrayContaining(["P0:inflated_experience", "P0:inflated_ownership", "P0:inflated_seniority"]));
  });
  it("allows ownership verbs the bank supports", () => {
    const t = tailored({ experience: [{ employer_id: "finlytics", bullets: [{ text: "Owned and designed the reconciliation matching engine in production.", source_ids: ["finlytics.recon-service"] }] }] });
    expect(truthCheck({ tailored: t, profile, bank }).issues.filter((i) => i.type === "inflated_ownership")).toEqual([]);
  });
  it("normalises number formats", () => {
    expect(numbersIn("~1,20,000 tx and 2k rps, 40%").map((n) => n.values[0])).toEqual(["120000", "2", "40"]);
    expect(numbersIn("2k")[0].values).toContain("2000");
  });
  it("dropFailing removes unsupported content and restores the master summary", () => {
    const bad = tailored({ summary: "Engineer with 5 years of experience." , experience: [{ employer_id: "finlytics", bullets: [{ text: "Saved 99% costs.", source_ids: ["finlytics.recon-service"] }, { text: "Designed and built a FastAPI + Celery service.", source_ids: ["finlytics.recon-service"] }] }] });
    const report = truthCheck({ tailored: bad, profile, bank });
    const fixed = dropFailing(bad, report, masterFallback(profile));
    expect(fixed.experience[0].bullets).toHaveLength(1);
    expect(fixed.summary).toContain("1 year of experience");
    expect(truthCheck({ tailored: fixed, profile, bank }).pass).toBe(true);
  });
});

describe("edits and trimming", () => {
  it("applies reviewer edits by path", () => {
    const t = applyEdits(tailored(), [{ path: "summary", new_text: "New summary." }, { path: "experience.finlytics[1]", new_text: "Edited." }, { path: "bogus", new_text: "x" }]);
    expect(t.summary).toBe("New summary.");
    expect(t.experience[0].bullets[1].text).toBe("Edited.");
  });
  it("trims least important content first", () => {
    const t = tailored({ projects: [{ entry_id: "a", bullets: [{ text: "1", source_ids: [] }, { text: "2", source_ids: [] }] }, { entry_id: "b", bullets: [{ text: "1", source_ids: [] }] }] });
    expect(trimOnce(t)!.projects[0].bullets).toHaveLength(1);
  });
});

describe("render + ATS", () => {
  it("facts come from facts.yaml verbatim; dates are month ranges", () => {
    const doc = buildResumeDoc(profile.facts, tailored(), projectNames(bank));
    expect(doc.experience.map((e) => [e.title, e.employer, e.dates])).toEqual([
      ["Software Engineer", "Finlytics Solutions Pvt Ltd", "Sep 2025 – Present"],
      ["Software Engineering Intern", "CloudNest Labs", "Jan 2025 – Jun 2025"],
    ]);
    expect(fmtMonth("2025-03")).toBe("Mar 2025");
    expect(docToText(doc)).toContain("EDUCATION");
  });
  it("renders a 1-page PDF with a clean text layer and scores it", async () => {
    const doc = buildResumeDoc(profile.facts, tailored(), projectNames(bank));
    const { pdf, pages } = await renderPdf(doc);
    expect(pages).toBe(1);
    const layer = await pdfText(pdf);
    expect(layer.text).toContain("WORK EXPERIENCE");
    expect(layer.text).toContain(profile.facts.contact.email);
    const ats = atsCheck(layer.text, pages, doc, ["Python", "FastAPI", "Kubernetes"], 1, profile.facts.contact);
    expect(ats.matched).toEqual(["Python", "FastAPI"]);
    expect(ats.missing).toEqual(["Kubernetes"]);
    expect(ats.checks.every((c) => c.ok)).toBe(true);
    expect(ats.score).toBe(Math.round(70 * (2 / 3) + 30));
  });
  it("special characters in content can't break the template", async () => {
    const doc = buildResumeDoc(profile.facts, tailored({ summary: 'Uses #hash, *stars*, $money$, \\backslash, "quotes" and <tags>.' }), projectNames(bank));
    await expect(renderPdf(doc)).resolves.toBeTruthy();
    await expect(renderPdf(doc, "campus")).resolves.toBeTruthy();
  });
  it("campus template: 1 page, sections in reading order (no table reordering)", async () => {
    const doc = buildResumeDoc(profile.facts, tailored(), projectNames(bank));
    const { pdf, pages } = await renderPdf(doc, "campus");
    expect(pages).toBe(1);
    const { text } = await pdfText(pdf);
    const order = ["WORK EXPERIENCE", "PROJECTS", "EDUCATION", "SKILLS"].map((h) => text.indexOf(h));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).toContain(profile.facts.contact.email);
  });
  it("renders a DOCX (zip)", async () => {
    const buf = await renderDocx(buildResumeDoc(profile.facts, tailored(), projectNames(bank)));
    expect(buf.subarray(0, 2).toString()).toBe("PK");
  });
  it("file naming", () => {
    expect(materialBaseName("Aarav Kulkarni", "Acme Pvt. Ltd.", "SDE-1 (Backend)")).toBe("Aarav_Kulkarni_Acme_Pvt_Ltd_SDE_1_Backend");
  });
});

describe("letters", () => {
  it("flags invented numbers and inflated years in prose", () => {
    const issues = checkProse("With 4 years of experience I cut costs by 63% and handled ~120,000 transactions a day.", profile, "cover_letter");
    expect(issues.map((i) => `${i.type}:${i.claim}`)).toEqual(expect.arrayContaining(["inflated_experience:4 years", "invented_metric:63%"]));
    expect(issues.find((i) => i.claim.startsWith("120"))).toBeUndefined();
  });
  it("markdown rendering", () => {
    const job = { company: "Acme", title: "SDE" } as JobPosting;
    expect(coverLetterMarkdown({ subject: "Hi", body: "Dear team", issues: [] }, job)).toContain("**Subject:** Hi");
    expect(screeningMarkdown([{ question: "CTC?", answer: "NEEDS YOU: expected CTC", source: "needs_you" }], job)).toContain("1 question(s) need your input");
  });
});

describe("generateResume pipeline (fake LLM)", () => {
  it("drafts, reviews, repairs a bad draft and renders", async () => {
    let call = 0;
    const fake: LLM = {
      provider: "gemini",
      generateJSON: async ({ label }) => {
        call++;
        if (label!.startsWith("tailor")) {
          // Draft contains one invented metric that the truth check must catch.
          const t = tailored();
          t.experience[0].bullets.push({ text: "Improved throughput by 300%.", source_ids: ["finlytics.recon-service"] });
          return { data: t as any, model: "fake" };
        }
        if (label!.startsWith("review")) return { data: { edits: [{ path: "summary", new_text: "Backend engineer with 1 year of experience building FastAPI services on PostgreSQL.", reason: "sharper" }], issues: [] } as any, model: "fake" };
        if (label!.startsWith("repair")) return { data: tailored() as any, model: "fake" };
        throw new Error("unexpected call " + label);
      },
    };
    const job: JobPosting & { id: string } = { id: "j_test", source: "lever", source_job_id: "1", company: "Acme", title: "Backend Engineer", location: "Pune", remote: "onsite", url: "u", apply_url: "u", posted_date: "", deadline: "", salary: "", jd_text: "Python FastAPI PostgreSQL", jd_quality: "full" };
    const res = await generateResume({ llm: fake, job, profile, cfg });
    expect(call).toBe(3); // draft + review + repair
    expect(res.record.truth.pass).toBe(true);
    expect(res.record.doc.experience[0].bullets.join(" ")).not.toContain("300%");
    expect(res.record.ats.pages).toBe(1);
    expect(res.pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(res.record.version).toBe(1);
  }, 60_000); // prints through a real browser when the template is hybrid
});
