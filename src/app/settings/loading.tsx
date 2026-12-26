import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">Loading settings</span>
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-5 w-full max-w-md" />
      <Skeleton className="h-5 w-full max-w-xl" />
      <Card className="space-y-5">
        <Skeleton className="h-5 w-64" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-start justify-between gap-6">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </Card>
      <Card className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </Card>
    </div>
  );
}
