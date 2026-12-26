import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">Loading skills</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-5 w-full max-w-2xl" />
      </div>
      <Skeleton className="h-8 w-full max-w-sm" />
      <div className="space-y-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={i} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56" />
              </div>
              <Skeleton className="h-8 w-60" />
            </div>
            <Skeleton className="h-6 w-3/4" />
          </Card>
        ))}
      </div>
    </div>
  );
}
