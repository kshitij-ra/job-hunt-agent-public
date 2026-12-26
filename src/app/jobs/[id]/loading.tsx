import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** The job page's shape: header, next step, tabs, then the two Overview columns. */
export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <p className="sr-only" role="status">
        Loading the job
      </p>
      <div className="space-y-3">
        <Skeleton className="h-4 w-12" />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-72 space-y-2">
            <Skeleton className="h-8 w-full max-w-md" />
            <Skeleton className="h-5 w-full max-w-xs" />
            <Skeleton className="h-5 w-full max-w-sm" />
          </div>
          <Skeleton className="h-8 w-40 max-md:w-full" />
        </div>
      </div>
      <Card className="flex items-center gap-4">
        <Skeleton className="size-9 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-5 w-full max-w-56" />
          <Skeleton className="h-5 w-full max-w-sm" />
        </div>
      </Card>
      <div className="flex h-10 items-center gap-5 border-b border-border">
        {["w-16", "w-16", "w-24", "w-14"].map((w, i) => (
          <Skeleton key={i} className={`h-4 ${w}`} />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="space-y-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-12 w-full" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-7 w-full" />
          ))}
        </Card>
        <Card className="space-y-4">
          <Skeleton className="h-5 w-20" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </Card>
      </div>
    </div>
  );
}
