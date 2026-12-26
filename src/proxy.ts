/**
 * Redirects signed-out visitors to /signin before any page renders.
 * (Every server action and API route also checks the session itself.)
 */
import { NextResponse } from "next/server";
import { auth, authDisabled } from "@/auth";

export default auth((req) => {
  if (authDisabled || req.auth?.user) return NextResponse.next();
  const url = new URL("/signin", req.nextUrl.origin);
  return NextResponse.redirect(url);
});

export const config = {
  // Everything except the sign-in page, Auth.js endpoints, health checks
  // (which check the session or a token themselves) and static assets.
  matcher: ["/((?!signin|api/auth|api/health|_next/static|_next/image|favicon.ico).*)"],
};
