import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { ReactNode } from "react";
import { auth, authDisabled } from "@/auth";
import { AppShell } from "@/components/app-shell/app-shell";
import { FlashToast, Toaster } from "@/components/ui/toaster";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Job Hunt", template: "%s · Job Hunt" }, robots: { index: false, follow: false } };
// Never user-scalable=no: pinch zoom stays on. viewport-fit=cover lets the app shell use safe-area insets.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#141416" },
  ],
};
// Always render with fresh sheet data.
export const dynamic = "force-dynamic";

/**
 * A streamed page arrives hidden at the end of <body>, and React's script swaps it for the loading skeleton.
 * Without scripts nothing would swap it, so show it where it is and drop the skeleton. The `theme` layer is
 * there because Tailwind hides [hidden] with !important in `base`, and among !important rules the earlier layer wins.
 */
const NO_JS = `main:not(:has(h1)),[data-js-only],[data-skeleton]{display:none!important}@layer theme{div[hidden][id^="S:"]:has(h1){display:block!important;max-width:80rem;margin-inline:auto;padding:1rem}}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = authDisabled ? null : await auth();
  const signedIn = authDisabled || !!session?.user;
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans">
        <noscript>
          <style>{NO_JS}</style>
        </noscript>
        <Providers>
          {signedIn ? (
            <AppShell email={session?.user?.email} localMode={authDisabled}>
              {children}
            </AppShell>
          ) : (
            children
          )}
          <Toaster />
          <FlashToast />
        </Providers>
      </body>
    </html>
  );
}
