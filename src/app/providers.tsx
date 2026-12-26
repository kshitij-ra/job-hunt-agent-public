"use client";

import { ThemeProvider, useTheme } from "next-themes";
import { useEffect, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Browser-chrome colours. Keep in step with `viewport.themeColor` in layout.tsx. */
const THEME_COLOR = { light: "#ffffff", dark: "#141416" } as const;

/**
 * The `viewport.themeColor` tags follow the OS setting through `media`. When the
 * user picks a theme by hand, those tags would disagree, so this points them
 * all at the colour of the theme in use.
 */
function ThemeColorSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (!metas.length) return;
    metas.forEach((m) => {
      m.content = THEME_COLOR[resolvedTheme];
      m.removeAttribute("media");
    });
  }, [resolvedTheme]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ThemeColorSync />
      <TooltipProvider>{children}</TooltipProvider>
    </ThemeProvider>
  );
}
