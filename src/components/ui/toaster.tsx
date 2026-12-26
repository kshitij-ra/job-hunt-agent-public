"use client";

import { CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { useTheme } from "next-themes";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Toaster as Sonner, toast } from "sonner";

/**
 * The one toast host (mount once, in layout.tsx). Sonner owns the live region,
 * stacking and swipe-away; the look is ours, from tokens (`unstyled`). On a phone
 * Sonner stretches the toast across the bottom, so it is raised above the tab bar.
 */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      position="bottom-right"
      // `offset` covers 600 to 767 px, where Sonner is in its desktop layout but the tab bar still shows.
      offset={{ bottom: "calc(var(--tab-bar-height, 0px) + 1.5rem)" }}
      mobileOffset={{ bottom: "calc(var(--tab-bar-height, 0px) + 0.75rem)", left: "0.75rem", right: "0.75rem" }}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      visibleToasts={3}
      icons={{
        success: <CheckCircle2 size={16} strokeWidth={1.75} className="text-success-text" aria-hidden="true" />,
        warning: <TriangleAlert size={16} strokeWidth={1.75} className="text-warning-text" aria-hidden="true" />,
        error: <CircleAlert size={16} strokeWidth={1.75} className="text-danger-text" aria-hidden="true" />,
        info: <Info size={16} strokeWidth={1.75} className="text-fg-muted" aria-hidden="true" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: "flex w-full items-start gap-2.5 rounded-lg bg-surface p-3 text-small text-fg shadow-raised",
          icon: "mt-0.5 shrink-0",
          content: "min-w-0 flex-1",
          title: "font-medium wrap-break-word",
          description: "text-fg-muted",
          actionButton: "press rounded-sm bg-accent px-2 py-1 text-small font-medium text-accent-fg",
          cancelButton: "press rounded-sm bg-surface-2 px-2 py-1 text-small text-fg",
        },
      }}
    />
  );
}

/** What `go()` in actions.ts puts in the URL: `?msg=...&tone=warn|err` (no tone means ok). */
const TOASTS = { ok: toast.success, warn: toast.warning, err: toast.error } as const;

function FlashToastInner() {
  const params = useSearchParams();
  const msg = params.get("msg");
  const tone = params.get("tone");
  const field = params.get("field");

  useEffect(() => {
    if (!msg) return;
    const show = TOASTS[tone === "warn" || tone === "err" ? tone : "ok"];
    // A stable id (the message itself), so a StrictMode double effect replaces the toast instead of stacking a second one.
    // With a `field`, the page shows the message next to that input instead (the page read it during this render).
    if (!field) show(msg, { id: msg });
    // Strip the message so a reload or a bookmark doesn't replay it. replaceState keeps the page as it is (no refetch).
    const url = new URL(window.location.href);
    for (const k of ["msg", "tone", "field"]) url.searchParams.delete(k);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [msg, tone, field]);

  return null;
}

/**
 * Turns the `?msg=` a server action redirects with into a toast, once, and removes it from the URL (A-07).
 * Without JavaScript the page's `<noscript>` note shows the message instead.
 */
export function FlashToast() {
  return (
    <Suspense fallback={null}>
      <FlashToastInner />
    </Suspense>
  );
}
