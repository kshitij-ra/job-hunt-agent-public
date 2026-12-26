/**
 * Loads the hybrid template's bundled assets (templates/resume-hybrid/) and
 * inlines them as data URIs, so the HTML is one self-contained string: the
 * browser never fetches anything, on a PC, in Actions or on Vercel.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "../paths";
import type { Accent, HybridAssets } from "./html";

export const HYBRID_DIR = join(REPO_ROOT, "templates", "resume-hybrid");

const FONTS: { family: string; file: string; style: "normal" | "italic"; weight: string }[] = [
  { family: "Instrument Serif", file: "InstrumentSerif-Regular.ttf", style: "normal", weight: "400" },
  { family: "Instrument Serif", file: "InstrumentSerif-Italic.ttf", style: "italic", weight: "400" },
  { family: "Source Serif 4", file: "SourceSerif4[opsz,wght].ttf", style: "normal", weight: "200 900" },
  { family: "Source Serif 4", file: "SourceSerif4-Italic[opsz,wght].ttf", style: "italic", weight: "200 900" },
  { family: "JetBrains Mono", file: "JetBrainsMono[wght].ttf", style: "normal", weight: "100 800" },
];

let cached: HybridAssets | null = null;

export function loadHybridAssets(): HybridAssets {
  if (cached) return cached;
  const fontCss = FONTS.map((f) => {
    const b64 = readFileSync(join(HYBRID_DIR, "fonts", f.file)).toString("base64");
    return `@font-face{font-family:"${f.family}";src:url(data:font/ttf;base64,${b64}) format("truetype");font-style:${f.style};font-weight:${f.weight};font-display:block}`;
  }).join("\n");
  const labels = new Map<string, string>();
  const label = (accent: Accent, n: number) => {
    const key = `${accent}-${String(n).padStart(2, "0")}`;
    let uri = labels.get(key);
    if (!uri) {
      uri = `data:image/png;base64,${readFileSync(join(HYBRID_DIR, "labels", `${key}.png`)).toString("base64")}`;
      labels.set(key, uri);
    }
    return uri;
  };
  cached = { fontCss, label };
  return cached;
}
