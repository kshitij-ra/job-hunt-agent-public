"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Command } from "cmdk";
import { Download, Monitor, Moon, Sun, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ScoreBadge } from "@/components/ui/score-badge";
import { Spinner } from "@/components/ui/spinner";
import type { Thresholds } from "@/lib/ui/bands";
import { ALL_ITEMS } from "@/lib/ui/nav";
import { addRecent, matchScore, parseRecent, search, type PaletteIndex, type RecentEntry } from "@/lib/ui/palette";
import { NavIcon } from "./nav-icons";

type Data = PaletteIndex & { thresholds: Thresholds };

const RECENT_KEY = "job-hunt:palette-recent";
function readRecent(): RecentEntry[] {
  try {
    return parseRecent(localStorage.getItem(RECENT_KEY));
  } catch {
    return []; // storage blocked
  }
}
function remember(entry: RecentEntry) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(addRecent(readRecent(), entry)));
  } catch {
    // A full or blocked store only costs the "Recent" list.
  }
}

/** The index is fetched the first time the palette opens and kept for the session; a failure retries on the next open. */
function usePaletteData(open: boolean) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const res = await fetch("/api/palette");
      // A signed-out request is redirected to the sign-in page by the proxy before the route can answer 401.
      if (res.status === 401 || res.redirected) setError("Your sign-in expired. Reload the page to sign in again.");
      else if (!res.ok) setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't load your jobs.");
      else setData((await res.json()) as Data);
    } catch {
      setError("Couldn't load your jobs. Check your connection.");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (open && !data) void load();
  }, [open, data, load]);

  return { data, error, load };
}

/**
 * Ctrl/Cmd+K: jump to a page, job or notice. A cmdk list in a Base UI dialog,
 * with no open or close animation: it's a keyboard action.
 */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const state = usePaletteData(open);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Popup className="fixed top-[10dvh] left-1/2 z-50 flex max-h-[70dvh] w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-lg bg-surface text-fg shadow-overlay">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <PaletteBody {...state} close={() => onOpenChange(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const ITEM = "flex min-h-9 cursor-pointer select-none items-center gap-2.5 rounded-md px-2 py-1.5 text-body data-[selected=true]:bg-surface-2 pointer-coarse:min-h-11";
const HEADING = "**:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1 **:[[cmdk-group-heading]]:text-caption **:[[cmdk-group-heading]]:text-fg-muted";

/** Mounted only while open, so the query and the recent list are fresh each time. */
function PaletteBody({ data, error, load, close }: ReturnType<typeof usePaletteData> & { close: () => void }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [recent] = useState(readRecent);
  // cmdk's onSelect carries no event, so the modifier is noted on the key or click that caused it.
  const newTab = useRef(false);
  const q = query.trim();

  function go(href: string, entry?: RecentEntry) {
    if (entry) remember(entry);
    if (newTab.current) window.open(href, "_blank", "noopener");
    else router.push(href);
    newTab.current = false;
    close();
  }

  const item = (value: string, onSelect: () => void, children: ReactNode) => (
    <Command.Item key={value} value={value} onSelect={onSelect} className={ITEM}>
      {children}
    </Command.Item>
  );
  const two = (title: string, sub: string) => (
    <span className="min-w-0 flex-1">
      <span className="block truncate">{title}</span>
      {sub && <span className="block truncate text-small text-fg-muted">{sub}</span>}
    </span>
  );

  const dark = resolvedTheme === "dark";
  const actions = [
    { id: "theme", label: dark ? "Switch to light theme" : "Switch to dark theme", icon: dark ? <Sun /> : <Moon />, run: () => setTheme(dark ? "light" : "dark") },
    { id: "system-theme", label: "Use system theme", icon: <Monitor />, run: () => setTheme("system") },
    { id: "export", label: "Export jobs CSV", icon: <Download />, run: () => window.location.assign("/api/export") },
  ].filter((a) => !q || matchScore(a.label, q) > 0);
  const pages = ALL_ITEMS.filter((p) => !q || matchScore(p.label, q) > 0);
  const jobs = data ? search(data.jobs, q, (j) => `${j.title} ${j.company}`, 20) : [];
  const govt = data ? search(data.govt, q, (g) => `${g.org} ${g.post}`, 10) : [];

  return (
    <Command
      label="Search jobs, notices and pages"
      shouldFilter={false}
      // Ctrl+K closes the palette, so cmdk mustn't also treat it as "move up".
      vimBindings={false}
      loop
      onKeyDown={(e) => {
        if (e.key === "Enter") newTab.current = e.metaKey || e.ctrlKey;
      }}
      className="flex min-h-0 flex-col"
    >
      <div className="flex items-center gap-2 border-b border-border p-2">
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder="Search jobs, notices and pages"
          className="h-9 min-w-0 flex-1 rounded-sm bg-transparent px-2 text-body text-fg placeholder:text-fg-subtle"
        />
        <Dialog.Close render={<Button variant="ghost" iconOnly icon={<X />} aria-label="Close search" />} />
      </div>
      <Command.List
        label="Results"
        onClickCapture={(e) => {
          newTab.current = e.metaKey || e.ctrlKey;
        }}
        className="min-h-0 flex-1 scroll-py-1 overflow-y-auto overscroll-contain p-1"
      >
        {q && !data && !error && (
          <Command.Loading label="Loading your jobs">
            <p className="flex items-center gap-2 p-2 text-small text-fg-muted">
              <Spinner /> Loading your jobs…
            </p>
          </Command.Loading>
        )}
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 p-2 text-small text-danger-text">
            <span className="min-w-0">{error}</span>
            <Button size="sm" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
        {data && q && <Command.Empty className="p-6 text-center text-body text-fg-muted">No matches.</Command.Empty>}

        {!q && recent.length > 0 && (
          <Command.Group heading="Recent" className={HEADING}>
            {recent.map((r) => item(`recent:${r.href}`, () => go(r.href, r), two(r.title, r.sub)))}
          </Command.Group>
        )}
        {jobs.length > 0 && (
          <Command.Group heading="Jobs" className={HEADING}>
            {jobs.map((j) => {
              const href = `/jobs/${encodeURIComponent(j.id)}`;
              return item(
                `job:${j.id}`,
                () => go(href, { href, title: j.title, sub: j.company }),
                <>
                  {two(j.title, j.company)}
                  <StatusBadge status={j.status} />
                  <ScoreBadge score={j.score} thresholds={data!.thresholds} />
                </>,
              );
            })}
          </Command.Group>
        )}
        {govt.length > 0 && (
          <Command.Group heading="Government notices" className={HEADING}>
            {govt.map((g) => {
              const href = `/govt/${encodeURIComponent(g.id)}`;
              return item(
                `govt:${g.id}`,
                () => go(href, { href, title: g.post || g.org, sub: g.org }),
                <>
                  {two(g.post || g.org, g.org)}
                  <StatusBadge kind="govt" status={g.status} />
                </>,
              );
            })}
          </Command.Group>
        )}
        {pages.length > 0 && (
          <Command.Group heading="Pages" className={HEADING}>
            {pages.map((p) =>
              item(
                `page:${p.href}`,
                () => go(p.href),
                <>
                  <span className="text-fg-muted">
                    <NavIcon href={p.href} />
                  </span>
                  {two(p.label, "")}
                </>,
              ),
            )}
          </Command.Group>
        )}
        {actions.length > 0 && (
          <Command.Group heading="Actions" className={HEADING}>
            {actions.map((a) =>
              item(
                `action:${a.id}`,
                () => {
                  a.run();
                  close();
                },
                <>
                  <span className="text-fg-muted *:size-5">{a.icon}</span>
                  {two(a.label, "")}
                </>,
              ),
            )}
          </Command.Group>
        )}
      </Command.List>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-3 py-2 text-caption text-fg-subtle pointer-coarse:hidden">
        <span>
          <Kbd>Enter</Kbd> open
        </span>
        <span>
          <Kbd mod>Enter</Kbd> new tab
        </span>
        <span>
          <Kbd>/</Kbd> search a list
        </span>
        <span>
          <Kbd>Esc</Kbd> close
        </span>
      </p>
    </Command>
  );
}
