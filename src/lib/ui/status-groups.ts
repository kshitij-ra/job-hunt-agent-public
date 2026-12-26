/** How the status menu groups its choices. A test checks that every status is in exactly one group. */
import type { GOVT_STATUSES, STATUSES } from "../schema";

type JobStatus = (typeof STATUSES)[number];
type GovtStatus = (typeof GOVT_STATUSES)[number];

export const STATUS_GROUPS: { job: { label: string; statuses: JobStatus[] }[]; govt: { label: string; statuses: GovtStatus[] }[] } = {
  job: [
    { label: "Decide", statuses: ["new", "shortlisted", "prep_first", "excluded"] },
    { label: "Apply", statuses: ["ready_to_apply", "applying", "needs_me", "applied"] },
    { label: "Outcome", statuses: ["interview", "offer", "rejected"] },
  ],
  govt: [
    { label: "Decide", statuses: ["new", "shortlisted", "excluded"] },
    { label: "Apply", statuses: ["ready_to_apply", "applying", "needs_me", "applied", "missed"] },
    { label: "Outcome", statuses: ["exam_scheduled", "selected", "rejected"] },
  ],
};
