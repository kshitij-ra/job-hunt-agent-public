/**
 * GET /api/health/resume: prints a built-in sample resume (no personal data)
 * with the hybrid template and reports what happened, so a deployment can be
 * checked without generating real materials. Open it while signed in,
 * or call it with `Authorization: Bearer $HEALTH_TOKEN` when that env var is
 * set (for scripted checks of a deployment).
 */
import { NextResponse } from "next/server";
import { auth, authDisabled } from "@/auth";
import { env } from "@/lib/env";
import { findBrowser } from "@/lib/materials/browser";
import { pdfText, renderPdf } from "@/lib/materials/render";
import { SAMPLE_RESUME as SAMPLE } from "@/lib/materials/sample";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function allowed(req: Request): Promise<boolean> {
  const token = env("HEALTH_TOKEN");
  if (token && req.headers.get("authorization") === `Bearer ${token}`) return true;
  if (authDisabled) return true;
  return Boolean((await auth())?.user);
}

export async function GET(req: Request) {
  if (!(await allowed(req))) return NextResponse.json({ ok: false, error: "sign in first" }, { status: 401 });
  const choice = findBrowser();
  const browser = !choice ? "none" : choice.kind === "serverless" ? "serverless (@sparticuz/chromium)" : `${choice.source} (${choice.path})`;
  const started = Date.now();
  try {
    const { pdf, pages } = await renderPdf(SAMPLE, "hybrid", { accent: "navy" });
    // ?format=pdf returns the sample itself, to compare with a local print.
    if (new URL(req.url).searchParams.get("format") === "pdf") {
      return new NextResponse(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="resume-health.pdf"' } });
    }
    const { text } = await pdfText(pdf);
    const flat = text.replace(/\s+/g, " ");
    const expected = ["Sample Candidate", "SUMMARY", "EXPERIENCE", "sample@example.com", "truth-check"];
    const missing = expected.filter((s) => !flat.includes(s));
    return NextResponse.json({ ok: pages === 1 && !missing.length, browser, pages, bytes: pdf.length, ms: Date.now() - started, missing_text: missing });
  } catch (e) {
    return NextResponse.json({ ok: false, browser, ms: Date.now() - started, error: (e as Error).message }, { status: 500 });
  }
}
