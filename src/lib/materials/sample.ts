/** A made-up resume (no personal data) for checking that a deployment prints resumes. */
import type { ResumeDoc } from "./model";

export const SAMPLE_RESUME: ResumeDoc = {
  name: "Sample Candidate",
  headline: "Software Engineer | TypeScript, Python, AWS",
  role: "Software Engineer",
  tagline: "TypeScript, Python, AWS",
  contact: ["Pune, India", "sample@example.com", "+91 90000 00000", "github.com/sample"],
  contact_line: "Pune, India  |  sample@example.com  |  +91 90000 00000  |  github.com/sample",
  summary: "Engineer building reliable back-end services and the tooling around them, with a truth-check step before anything ships.",
  experience: [
    { title: "Software Engineer", employer: "Example Corp", location: "Pune", dates: "Jan 2025 – Present", bullets: ["Built a service that reconciles 120,000 transactions a day.", "Cut p95 latency from 1.8 s to 350 ms with better indexes."] },
  ],
  projects: [{ name: "Job Hunt Agent", link: "github.com/sample/jha", tech: "TypeScript, Next.js", dates: "2026", bullets: ["Finds, scores and tailors job applications."] }],
  education: [{ degree: "B.Tech, Computer Science", institution: "Example University", line: "B.Tech, Computer Science — Example University", detail: "8.5 CGPA", dates: "2020 – 2024" }],
  certifications: [],
  cert_groups: [{ issuer: "AWS", items: "Solutions Architect – Associate (2024)" }],
  skills: [{ category: "Languages", items: "TypeScript, Python, SQL" }],
};
