import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">Loading government jobs</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-5 w-full max-w-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={i} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-12" />
          </Card>
        ))}
      </div>
      <Skeleton className="h-8 w-full max-w-2xl" />
      <Skeleton className="h-8 w-full max-w-md" />
      <Card inset className="hidden divide-y divide-border md:block">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-start gap-4 px-4 py-3">
            <Skeleton className="size-4" />
            <Skeleton className="h-5 w-24" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-28" />
          </div>
        ))}
      </Card>
      <div className="space-y-3 md:hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={i} className="space-y-2">
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        ))}
      </div>
    </div>
  );
}
