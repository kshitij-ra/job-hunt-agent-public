/** GET /api/export?<same filters as /jobs> -> CSV download of the filtered jobs. */
import { requireUser } from "@/auth";
import { getJobs } from "@/lib/dashboard/data";
import { filterJobs, toCsv, type JobFilters } from "@/lib/dashboard/logic";
import { JOB_COLUMNS } from "@/lib/schema";

export async function GET(req: Request) {
  try {
    await requireUser();
  } catch {
    return new Response("Not signed in", { status: 401 });
  }
  const filters = Object.fromEntries(new URL(req.url).searchParams) as JobFilters;
  const rows = filterJobs(await getJobs(), filters);
  const csv = toCsv(rows, JOB_COLUMNS.map((c) => c.name));
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="jobs-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
