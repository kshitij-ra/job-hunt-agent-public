import { Skeleton } from "@/components/ui/skeleton";

/** The generic page shape (header, toolbar, eight rows), for routes without their own. */
export default function Loading() {
  return (
    <div className="space-y-6">
      <p role="status" className="sr-only">
        Loading…
      </p>
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-full max-w-md" />
      </div>
      <Skeleton className="h-8 w-full max-w-lg" />
      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
