import { cn } from "@/lib/ui/cn";

/**
 * A placeholder block for `loading.tsx`. Give it the size of the thing that
 * will replace it (same grid, same row height), so nothing jumps when the data
 * arrives. The pulse is slow, and absent under reduced motion.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div data-skeleton="" aria-hidden="true" className={cn("animate-skeleton rounded-sm bg-surface-2 motion-reduce:animate-none", className)} />;
}
