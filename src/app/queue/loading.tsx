import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span role="status" className="sr-only">
        Loading the apply queue
      </span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-full max-w-2xl" />
        <Skeleton className="h-4 w-36" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="flex flex-wrap items-start gap-4">
            <Skeleton className="size-5" />
            <div className="min-w-0 flex-1 basis-60 space-y-2">
              <Skeleton className="h-5 w-3/5" />
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <Skeleton className="h-8 w-60 max-w-full" />
          </Card>
        ))}
      </div>
    </div>
  );
}
