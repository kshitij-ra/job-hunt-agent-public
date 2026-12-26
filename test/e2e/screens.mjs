// Screenshots of every dashboard route, in 2 viewports x 2 colour
// schemes, plus an index.html contact sheet.
//
//   npm run e2e -- screens [label] [--only=jobs,queue] [--full=0]
//
// Output: .cache/screens/<label>/<route>-<desktop|mobile>-<light|dark>[-full].png
// (label defaults to "latest"). Started by test/e2e/run.mjs, which sets the
// fake-Google env and builds the dashboard if needed.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { discoverRoutes, launchBrowser, parseArgs, root, settle, startDashboard } from "./browser.mjs";

const { flags, positional } = parseArgs(process.argv.slice(2));
const label = positional[0] ?? "latest";
const out = join(root, ".cache", "screens", label);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];
const SCHEMES = ["light", "dark"];

const server = await startDashboard();
const browser = await launchBrowser();
let failed = 0;
try {
  const probe = await browser.newPage();
  let routes = await discoverRoutes(probe, server.base);
  await probe.close();
  if (flags.only) routes = routes.filter((r) => String(flags.only).split(",").includes(r.name));

  const shots = [];
  // The four viewport/theme passes are independent, so they run side by side.
  const shoot = async (vp, scheme) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      colorScheme: scheme,
      deviceScaleFactor: vp.name === "mobile" ? 2 : 1,
      isMobile: vp.name === "mobile",
      hasTouch: vp.name === "mobile",
    });
    // next-themes reads this key.
    await ctx.addInitScript((s) => {
      try {
        localStorage.setItem("theme", s);
      } catch {}
    }, scheme);
    const page = await ctx.newPage();
    for (const r of routes) {
      const base = `${r.name}-${vp.name}-${scheme}`;
      try {
        const res = await page.goto(server.base + r.path, { waitUntil: "domcontentloaded" });
        await settle(page);
        if (res && res.status() >= 500) console.warn(`  ${r.path} returned ${res.status()} (${vp.name}/${scheme})`);
        await page.screenshot({ path: join(out, `${base}.png`) });
        let full = false;
        if (flags.full !== "0") {
          await page.screenshot({ path: join(out, `${base}-full.png`), fullPage: true });
          full = true;
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
        shots.push({ route: r.name, path: r.path, vp: vp.name, scheme, file: `${base}.png`, full: full ? `${base}-full.png` : null, overflow });
      } catch (e) {
        failed++;
        console.error(`  FAILED ${r.path} (${vp.name}/${scheme}): ${e.message.split("\n")[0]}`);
      }
    }
    await ctx.close();
  };
  await Promise.all(VIEWPORTS.flatMap((vp) => SCHEMES.map((scheme) => shoot(vp, scheme))));

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const groups = routes.map((r) => {
    const items = shots.filter((s) => s.route === r.name);
    const cells = items
      .map((s) => `<figure><a href="${esc(s.full ?? s.file)}"><img loading="lazy" src="${esc(s.file)}" alt="${esc(`${s.route} ${s.vp} ${s.scheme}`)}"></a><figcaption>${esc(s.vp)} / ${esc(s.scheme)}${s.overflow ? ' <b class="warn">sideways scroll</b>' : ""}</figcaption></figure>`)
      .join("");
    return `<section><h2>${esc(r.name)} <code>${esc(r.path)}</code></h2><div class="row">${cells}</div></section>`;
  });
  writeFileSync(
    join(out, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Screens: ${esc(label)}</title>
<style>body{font:14px system-ui;margin:16px;background:#f6f6f7;color:#111}h2{margin:24px 0 8px}code{font-weight:400;color:#555}
.row{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}figure{margin:0;flex:none}img{display:block;max-height:420px;border:1px solid #ccc}
figcaption{font-size:12px;color:#555;padding:4px 0}.warn{color:#b00020}</style>
<h1>Screens: ${esc(label)}</h1><p>${shots.length} screenshots, ${new Date().toISOString()}. Click one for the full page.</p>${groups.join("")}`,
  );
  const overflowing = shots.filter((s) => s.overflow);
  console.log(`\n${shots.length} screenshots for ${routes.length} routes in ${out}`);
  console.log(`Contact sheet: ${join(out, "index.html")}`);
  if (overflowing.length) console.log(`Sideways scroll on: ${[...new Set(overflowing.map((s) => `${s.route} (${s.vp})`))].join(", ")}`);
} finally {
  await browser.close();
  server.stop();
}
process.exit(failed ? 1 : 0);
