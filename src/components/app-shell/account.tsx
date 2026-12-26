import { LogOut, ShieldOff } from "lucide-react";
import { signOut } from "@/auth";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/ui/cn";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/signin" });
}

/** Who is signed in, or that sign-in is off. In the sidebar it shrinks to an icon on the rail. */
export function Account({ email, localMode, variant }: { email?: string | null; localMode: boolean; variant: "sidebar" | "sheet" }) {
  const rail = variant === "sidebar";
  if (localMode) {
    return (
      <p title="Local mode · sign-in off" className={cn("flex items-center gap-2 px-2.5 text-caption text-fg-subtle", rail && "max-lg:justify-center max-lg:px-0")}>
        <ShieldOff size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
        <span className={cn("min-w-0", rail && "max-lg:sr-only")}>Local mode · sign-in off</span>
      </p>
    );
  }
  return (
    <form action={signOutAction} className="space-y-1">
      <p title={email ?? undefined} className={cn("truncate px-2.5 text-caption text-fg-subtle", rail && "max-lg:sr-only")}>
        {email}
      </p>
      <SubmitButton variant="ghost" icon={<LogOut />} pendingLabel="" className="w-full" title="Sign out">
        <span className={cn(rail && "max-lg:sr-only")}>Sign out</span>
      </SubmitButton>
    </form>
  );
}
