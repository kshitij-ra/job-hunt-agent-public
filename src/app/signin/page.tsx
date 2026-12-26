import { Briefcase } from "lucide-react";
import type { Metadata } from "next";
import { signIn } from "@/auth";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata: Metadata = { title: "Sign in" };

/** Google's "G" in its brand colours, which Google's sign-in guidelines ask to keep. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-90 space-y-5 text-center">
        <div className="flex flex-col items-center gap-3">
          <span className="grid size-11 place-items-center rounded-lg bg-accent-subtle text-accent-text">
            <Briefcase size={22} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-title">Job Hunt</h1>
            <p className="mt-1 text-body text-fg-muted">Private dashboard. Sign in with your allowed Google account.</p>
          </div>
        </div>
        {error && (
          <Callout tone="danger" role="alert" className="text-left">
            {error === "AccessDenied" ? (
              <>
                This Google account isn&apos;t on the allowlist. Sign in with the account set in <code className="font-mono">ALLOWED_EMAILS</code>.
              </>
            ) : (
              <span className="wrap-anywhere">{`Sign-in failed (${error}). Try again.`}</span>
            )}
          </Callout>
        )}
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <SubmitButton variant="primary" size="lg" className="w-full" pendingLabel="Opening Google…">
            {/* The mark needs a white background to keep its colours on the accent button. */}
            <span className="grid place-items-center rounded-sm bg-accent-fg p-0.5">
              <GoogleMark />
            </span>
            Continue with Google
          </SubmitButton>
        </form>
      </Card>
    </main>
  );
}
