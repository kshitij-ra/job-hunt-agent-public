/** GET /api/palette -> the command palette's compact index (ids, titles, names, status, score). Read-only. */
import { requireUser } from "@/auth";
import { getConfig, getGovtJobs, getJobs } from "@/lib/dashboard/data";
import { friendlyError } from "@/lib/ui/errors";
import { buildPaletteIndex } from "@/lib/ui/palette";

export async function GET() {
  try {
    await requireUser();
  } catch {
    return new Response("Not signed in", { status: 401 });
  }
  try {
    // A Sheet without the govt tab still gets its jobs.
    const [jobs, govt] = await Promise.all([getJobs(), getGovtJobs().catch(() => [])]);
    const { apply_threshold, shortlist_threshold } = getConfig().scoring;
    return Response.json(
      { ...buildPaletteIndex(jobs, govt), thresholds: { apply: apply_threshold, shortlist: shortlist_threshold } },
      { headers: { "cache-control": "private, max-age=60" } },
    );
  } catch (e) {
    const { reason, fix } = friendlyError(e);
    return Response.json({ error: `${reason} ${fix}` }, { status: 502 });
  }
}
