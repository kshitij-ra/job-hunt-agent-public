import { FileQuestion } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NoticeNotFound() {
  return (
    <EmptyState
      icon={<FileQuestion />}
      title={
        <span role="heading" aria-level={1}>
          We couldn&apos;t find that notice
        </span>
      }
      action={
        <ButtonLink variant="primary" href="/govt">
          Back to Government jobs
        </ButtonLink>
      }
    >
      It may have been removed from the Sheet.
    </EmptyState>
  );
}
