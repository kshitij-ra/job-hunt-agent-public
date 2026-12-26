"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "./button";

/** Copies `text` to the clipboard. The label turns to "Copied" for two seconds, and is announced. */
export function CopyButton({ text, children = "Copy", variant = "secondary", size = "md", className }: { text: string; children?: string; variant?: "secondary" | "ghost"; size?: "sm" | "md"; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <>
      <Button
        data-js-only=""
        variant={variant}
        size={size}
        className={className}
        icon={copied ? <Check /> : <Copy />}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            // Clipboard access needs HTTPS or localhost, and permission.
            toast.error("Couldn't copy. Select the text and copy it yourself");
          }
        }}
      >
        {copied ? "Copied" : children}
      </Button>
      <span role="status" className="sr-only">
        {copied ? "Copied to the clipboard" : ""}
      </span>
    </>
  );
}
