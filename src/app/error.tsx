"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { friendlyError } from "@/lib/ui/errors";

export default function ErrorPage({ error, reset, retry }: { error: Error & { digest?: string }; reset: () => void; retry?: () => void }) {
  useEffect(() => console.error(error), [error]);

  // In production Next.js replaces a server error's message with a stock sentence; only the digest says which one it was.
  const hidden = !!error.digest && /omitted in production|server components render/i.test(error.message);
  const { reason, fix } = friendlyError(hidden ? "" : error);
  const details = [hidden ? "" : error.message, error.digest && `Error code: ${error.digest}`].filter(Boolean).join("\n");

  return (
    <div className="mx-auto max-w-prose">
      <EmptyState
        icon={TriangleAlert}
        title={
          <span role="heading" aria-level={1}>
            Couldn&apos;t load this page
          </span>
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {/* retry() fetches the data again; reset() only re-renders what already failed. */}
            <Button variant="primary" onClick={() => (retry ?? reset)()}>
              Try again
            </Button>
            <ButtonLink href="/">Go to Today</ButtonLink>
          </div>
        }
      >
        {reason} {fix}
      </EmptyState>
      {details && (
        <details className="text-center text-small text-fg-subtle">
          <summary className="cursor-pointer">Details</summary>
          <pre className="mt-2 text-left font-mono whitespace-pre-wrap wrap-anywhere">{details}</pre>
        </details>
      )}
    </div>
  );
}
