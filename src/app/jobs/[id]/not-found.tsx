import { FileQuestion } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function JobNotFound() {
  return (
    <EmptyState
      icon={<FileQuestion />}
      title={
        <span role="heading" aria-level={1}>
          We couldn&apos;t find that job
        </span>
      }
      action={
        <ButtonLink variant="primary" href="/jobs">
          Back to Jobs
        </ButtonLink>
      }
    >
      It may have been removed from the Sheet.
    </EmptyState>
  );
}
