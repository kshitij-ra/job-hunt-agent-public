import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">Loading the notice</span>
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-full max-w-xl" />
        <Skeleton className="h-5 w-full max-w-lg" />
        <Skeleton className="h-5 w-48" />
      </div>
      <Card className="flex items-center gap-4">
        <Skeleton className="size-9" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4 lg:col-start-2 lg:row-start-1">
          {[4, 3, 3].map((n, i) => (
            <Card key={i} className="space-y-3">
              <Skeleton className="h-5 w-28" />
              {Array.from({ length: n }, (_, j) => (
                <Skeleton key={j} className="h-9 w-3/4" />
              ))}
            </Card>
          ))}
        </div>
        <div className="space-y-4 lg:col-start-1 lg:row-start-1">
          <Card className="space-y-3">
            <Skeleton className="h-5 w-64" />
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </Card>
          <Card className="space-y-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-full max-w-md" />
          </Card>
        </div>
      </div>
    </div>
  );
}
