import { LoaderCircle } from "lucide-react";

/** A 14 px spinner. It keeps turning under reduced motion because it signals state. */
export function Spinner({ size = 14 }: { size?: number }) {
  return <LoaderCircle size={size} strokeWidth={1.75} aria-hidden="true" className="animate-spinner" />;
}
