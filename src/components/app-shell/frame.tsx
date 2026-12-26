"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PaletteProvider } from "./palette-context";

/**
 * Lays the shell out around the page. It's a client component because the root
 * layout can't read the path, and the sign-in page stays bare even when the
 * visitor already has a session (or sign-in is off).
 */
export function Frame({ sidebar, topBar, tabBar, children }: { sidebar: ReactNode; topBar: ReactNode; tabBar: ReactNode; children: ReactNode }) {
  if (usePathname() === "/signin") return <>{children}</>;
  return (
    <PaletteProvider>
      <a href="#main" className="sr-only rounded-md bg-accent px-3 py-2 text-body font-medium text-accent-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
        Skip to content
      </a>
      <div className="flex min-h-dvh print:block">
        {sidebar}
        <div className="min-w-0 flex-1">
          {topBar}
          <main id="main" tabIndex={-1} className="mx-auto max-w-7xl p-4 max-md:pb-[calc(var(--tab-bar-height)+1rem)] md:p-6 print:max-w-none print:p-0">
            {children}
          </main>
        </div>
      </div>
      {tabBar}
    </PaletteProvider>
  );
}
