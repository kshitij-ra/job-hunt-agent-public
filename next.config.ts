import type { NextConfig } from "next";

// What printing a resume needs at runtime: templates and fonts, the Typst
// compiler (with its native per-platform package), playwright and the
// serverless Chromium. About 140 MB, so only the printing routes get it.
const PRINT_FILES = [
  "./templates/**",
  "./node_modules/@myriaddreamin/**",
  "./node_modules/playwright-core/**",
  "./node_modules/@sparticuz/chromium/**",
];

const config: NextConfig = {
  // Load these from node_modules at runtime instead of bundling them: the Typst
  // compiler is a native module, and the Google SDKs are large server-only libraries.
  serverExternalPackages: [
    "@myriaddreamin/typst-ts-node-compiler",
    "unpdf",
    "@googleapis/sheets",
    "@googleapis/drive",
    "googleapis-common",
    "google-auth-library",
    "gaxios",
    "@google/genai",
    "@anthropic-ai/sdk",
    // Resume printing: loaded at runtime; the serverless Chromium reads
    // its compressed binary from its own bin/ folder, and playwright-core reads
    // browsers.json, which file tracing misses.
    "playwright-core",
    "@sparticuz/chromium",
  ],
  // Files the server reads at runtime must be shipped with the serverless
  // functions on Vercel. Every route needs config and profile. Only the routes
  // that print a resume (saving resume edits on /jobs/[id], the resume health
  // check) get the browser and templates (~90 MB): putting them on "/**" would
  // add that to every function, and all of it counts toward Vercel's
  // Functions Storage.
  outputFileTracingIncludes: {
    "/**": ["./config/**", "./profile/**", "./rubric.md"],
    "/jobs/\\[id\\]": PRINT_FILES,
    "/api/health/resume": PRINT_FILES,
  },
  // Local caches and outputs are matched by paths built from REPO_ROOT at runtime.
  // Every other route imports the printing code through actions.ts but never
  // runs it (render.ts and browser.ts load these modules on first use), so
  // tracing's copy is dropped there.
  outputFileTracingExcludes: {
    "/**": ["./.cache/**", "./out/**", ...PRINT_FILES],
  },
};

export default config;
