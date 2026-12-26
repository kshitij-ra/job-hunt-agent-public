import { FileQuestion } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <EmptyState
      icon={<FileQuestion />}
      title={
        <span role="heading" aria-level={1}>
          Page not found
        </span>
      }
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonLink variant="primary" href="/">
            Go to Today
          </ButtonLink>
          <ButtonLink href="/jobs">Go to Jobs</ButtonLink>
        </div>
      }
    >
      There&apos;s nothing at this address.
    </EmptyState>
  );
}
