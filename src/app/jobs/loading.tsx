import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const ROWS = Array.from({ length: 8 }, (_, i) => i);

export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <span role="status" className="sr-only">
        Loading jobs
      </span>
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-8 w-full max-w-xl" />
        <div className="flex flex-wrap items-end gap-2">
          <Skeleton className="h-8 min-w-56 flex-1 md:max-w-sm" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-32" />
        </div>
      </div>
      <Card inset className="max-md:hidden">
        <Skeleton className="h-9 rounded-none" />
        {ROWS.map((i) => (
          <div key={i} className="flex items-start gap-4 border-b border-border px-3 py-3">
            <Skeleton className="size-4" />
            <Skeleton className="h-5 w-8" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-20 max-lg:hidden" />
          </div>
        ))}
      </Card>
      <div className="space-y-3 md:hidden">
        {ROWS.slice(0, 5).map((i) => (
          <Card key={i} className="space-y-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-5 w-32" />
          </Card>
        ))}
      </div>
    </div>
  );
}
