/** Conversions between sheet rows and JobPosting objects, shared by scripts and the dashboard. */
import type { Row } from "./schema";
import type { JobPosting } from "./sources/types";

export function rowToPosting(r: Row, jdText: string): JobPosting & { id: string } {
  return {
    id: r.id,
    source: (r.source || "manual") as JobPosting["source"],
    source_job_id: r.source_job_id,
    company: r.company,
    title: r.title,
    location: r.location,
    remote: (r.remote || "unknown") as JobPosting["remote"],
    url: r.url,
    apply_url: r.apply_url || r.url,
    posted_date: r.posted_date,
    deadline: r.deadline,
    salary: r.salary,
    jd_text: jdText,
    jd_quality: (r.jd_quality || "full") as JobPosting["jd_quality"],
  };
}

export const finalScore = (r: Row): number => Number(r.final_score || r.my_score || r.ai_score || 0);
