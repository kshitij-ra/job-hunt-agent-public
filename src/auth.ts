/**
 * Dashboard authentication: Google sign-in (Auth.js v5), restricted to the
 * email(s) in ALLOWED_EMAILS. Anyone else is rejected at sign-in.
 *
 * Env: AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, ALLOWED_EMAILS.
 * Setup: docs/deploy-dashboard.md.
 *
 * AUTH_DISABLED=true skips auth for LOCAL development only; it is ignored on
 * Vercel (where VERCEL=1 is always set) so it can never open up production.
 */
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const allowedEmails = (process.env.ALLOWED_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export const authDisabled = process.env.AUTH_DISABLED === "true" && !process.env.VERCEL;

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  trustHost: true,
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    // Only verified Google accounts on the allowlist may sign in.
    signIn({ profile }) {
      const email = String(profile?.email ?? "").toLowerCase();
      return Boolean(profile?.email_verified) && allowedEmails.includes(email);
    },
  },
});

/** Throws unless the request is from a signed-in, allowed user. Call in every server action and route. */
export async function requireUser(): Promise<string> {
  if (authDisabled) return "local-dev";
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email || !allowedEmails.includes(email)) throw new Error("Not signed in");
  return email;
}
