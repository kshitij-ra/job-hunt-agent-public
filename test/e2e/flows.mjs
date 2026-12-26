// The dashboard's main flows, clicked through in a real browser on the worst-case data.
//
//   npm run e2e -- flows     (starts from a fresh `seed worst`)
//
// Typecheck and build can't see a dialog that doesn't submit or a menu that loses its form, so this does the
// things the owner does: change a status, bulk-exclude with a confirm, open the palette, use the phone nav.
// It writes to the fake Sheet only.
import { launchBrowser, startDashboard } from "./browser.mjs";

const server = await startDashboard();
const browser = await launchBrowser();
const results = [];

/** At most five pages at once: more than that and they starve each other into timeouts. */
let free = 5;
const waiting = [];
async function flow(...args) {
  if (free > 0) free--;
  else await new Promise((r) => waiting.push(r));
  try {
    await runFlow(...args);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else free++;
  }
}

/** Each flow gets its own context, so they can run side by side. */
async function runFlow(name, fn, { mobile = false, js = true } = {}) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: mobile, hasTouch: mobile, javaScriptEnabled: js });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  page.setDefaultNavigationTimeout(30_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && /hydrat|did not match|Minified React/i.test(m.text()) && errors.push(m.text().slice(0, 200)));
  try {
    await fn(page, (path) => page.goto(server.base + path, { waitUntil: js ? "networkidle" : "load" }));
    results.push({ name, ok: !errors.length, why: errors.join(" | ") });
  } catch (e) {
    results.push({ name, ok: false, why: [e.message.split("\n").slice(0, 3).join(" "), ...errors].join(" | ") });
    await page.screenshot({ path: `.cache/e2e/flow-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
  }
  await ctx.close();
}

const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const toast = (page, text) => page.locator("[data-sonner-toast]", { hasText: text }).first().waitFor();

try {
  // Flows that only read run together.
  await Promise.all([
    flow("skip link and nav", async (page, go) => {
      await go("/jobs");
      await page.keyboard.press("Tab");
      must((await page.evaluate(() => document.activeElement?.textContent)) === "Skip to content", "the first Tab stop isn't the skip link");
      must((await page.locator('nav[aria-label="Main"] a[aria-current="page"]').innerText()).includes("Jobs"), "Jobs isn't marked as the current page");
    }),
    flow("command palette", async (page, go) => {
      await go("/skills");
      await page.keyboard.press("Control+k");
      const box = page.getByRole("combobox");
      await box.waitFor();
      await box.fill("engineer");
      await page.getByRole("option").first().waitFor();
      await page.keyboard.press("Escape");
      await box.waitFor({ state: "detached" });
      await page.keyboard.press("Control+k");
      await page.getByRole("combobox").fill("follow");
      await page.keyboard.press("Enter");
      await page.waitForURL("**/followups");
    }),
    flow("filters keep working", async (page, go) => {
      await go("/jobs?status=all");
      // The shortcut exists once the page has hydrated.
      for (let i = 0; i < 20 && !(await page.evaluate(() => document.activeElement?.matches("main input"))); i++) {
        await page.keyboard.press("/");
        await page.waitForTimeout(150);
      }
      await page.keyboard.type("engineer");
      await page.keyboard.press("Enter");
      await page.waitForURL(/q=engineer/);
      must(page.url().includes("status=all"), "searching lost the status view");
      await page.getByRole("button", { name: /filter/i }).first().click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
    }),
    flow("job tabs and back link", async (page, go) => {
      await go("/jobs?status=all&sort=title");
      await page.locator('main a[href^="/jobs/"]:visible').first().click();
      await page.waitForURL(/\/jobs\/[^?]+/);
      await page.getByRole("link", { name: /^Activity/ }).click();
      await page.waitForURL(/tab=activity/);
      await page.locator("main").getByRole("link", { name: "Jobs", exact: true }).first().click();
      await page.waitForURL(/\/jobs\?/);
      must(page.url().includes("sort=title"), `the back link lost the list: ${page.url()}`);
    }),
    flow("not found", async (page, go) => {
      await go("/jobs/does-not-exist");
      await page.getByText("We couldn't find that job", { exact: false }).waitFor();
    }),
    flow("theme sticks", async (page, go) => {
      await go("/settings");
      await page.locator("main").getByRole("radio", { name: /dark/i }).or(page.locator("main").getByRole("button", { name: /dark/i })).first().click({ force: true });
      await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
      await page.reload();
      must(await page.evaluate(() => document.documentElement.classList.contains("dark")), "a reload lost the theme");
    }),
    flow("phone navigation", async (page, go) => {
      await go("/");
      await page.locator('nav[aria-label="Mobile"]').getByText("More").click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("link", { name: /Skills/ }).click();
      await page.waitForURL("**/skills");
      await sheet.waitFor({ state: "detached" });
    }, { mobile: true }),
    ...["/", "/jobs", "/jobs/j_w_resume", "/govt", "/queue", "/settings"].map((path) =>
      flow(`no JavaScript ${path}`, async (page, go) => {
        await go(path);
        must(await page.locator("h1:visible").count(), "no visible heading without JavaScript");
        must(!(await page.locator("[data-skeleton]:visible").count()), "a skeleton is still showing");
      }, { js: false }),
    ),
  ]);

  // Flows that write run one after another: they share one fake Sheet.
  await flow("status menu", async (page, go) => {
    await go("/jobs/j_w_resume");
    const trigger = page.getByRole("button", { name: /Change status/ }).first();
    await trigger.click();
    await page.getByRole("menuitem", { name: "Interview" }).click();
    await toast(page, "Moved to Interview");
    must(!page.url().includes("msg="), "the message stayed in the URL");
    await page.getByRole("button", { name: /Change status/ }).first().click();
    await page.getByRole("menuitem", { name: /Needs you/ }).click();
    const reason = page.getByRole("dialog").getByRole("textbox");
    await reason.waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    must(await reason.isVisible(), "an empty reason was accepted");
    await reason.fill("Create an account on the portal");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await toast(page, "Moved to Needs you");
    await page.getByText("Create an account on the portal").first().waitFor();
  });
  await flow("score validation", async (page, go) => {
    await go("/jobs/j_w_resume");
    const score = page.locator('input[name="my_score"]');
    await score.fill("82");
    await page.getByRole("button", { name: "Save score" }).click();
    await toast(page, "Your score saved: 82");
    await page.evaluate(() => document.querySelectorAll("form").forEach((f) => (f.noValidate = true)));
    await page.locator('input[name="my_score"]').fill("500");
    await page.getByRole("button", { name: "Save score" }).click();
    await page.getByText("Enter a number from 0 to 100").waitFor();
  });
  for (const mobile of [false, true])
    await flow(`bulk exclude ${mobile ? "phone" : "desktop"}`, async (page, go) => {
      await go("/jobs?status=new");
      const boxes = page.locator('input[name="ids"]:visible');
      const before = await boxes.count();
      must(before > 2, "not enough new jobs in the seed");
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await page.getByRole("button", { name: "Exclude…", exact: true }).click();
      await page.getByRole("alertdialog").getByText("Exclude 2 jobs?").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("alertdialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Exclude…", exact: true }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Exclude jobs" }).click();
      await toast(page, "2 jobs moved to Excluded");
      must((await page.locator('input[name="ids"]:visible').count()) === before - 2, "the excluded jobs are still listed");
    }, { mobile });
  await flow("bulk button and More menu", async (page, go) => {
    await go("/jobs?status=new");
    await page.locator('input[name="ids"]:visible').first().check();
    await page.getByRole("button", { name: "Shortlist", exact: true }).click();
    await toast(page, "1 job moved to Shortlisted");
    await page.locator('input[name="ids"]:visible').first().check();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: /Mark applied/ }).click();
    await toast(page, "Marked 1 job as applied");
  });
  await flow("exclude companies counts", async (page, go) => {
    await go("/jobs?status=new");
    await page.locator('input[name="ids"]:visible').first().check();
    await page.getByRole("button", { name: /Exclude their companies/ }).click();
    await page.getByRole("alertdialog").getByText(/will be marked excluded/).waitFor();
    await page.getByRole("alertdialog").getByRole("button", { name: "Exclude companies" }).click();
    await toast(page, /^Excluded .* hidden/);
  });
  await flow("government status asks for the number", async (page, go) => {
    await go("/govt?status=all");
    await page.locator('main a[href^="/govt/"]:visible').first().click();
    await page.waitForURL(/\/govt\/[^?]+/);
    await page.getByRole("button", { name: /Change status/ }).first().click();
    await page.getByRole("menuitem", { name: /^Applied/ }).click();
    await page.getByLabel(/Application number/).last().fill("APP-123");
    await page.getByRole("dialog").getByRole("button", { name: "Mark applied" }).click();
    await toast(page, "Marked as applied");
  });
  await flow("skill learned needs evidence", async (page, go) => {
    await go("/skills");
    await page.getByRole("button", { name: /Mark as learned/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    must(await dialog.getByRole("textbox").first().evaluate((el) => el.required), "evidence isn't required");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  });
  await flow("resume editor saves", async (page, go) => {
    await go("/jobs/j_w_resume?tab=materials");
    const headline = page.locator('[name="headline"]');
    if (!(await headline.isVisible())) await page.getByText("Edit tailored resume").first().click();
    must((await page.locator('textarea[name^="exp."]').count()) > 0, "no experience bullets to edit");
    await headline.fill("Backend engineer, edited");
    await page.getByRole("button", { name: "Save and re-export" }).click();
    await page.locator("[data-sonner-toast]", { hasText: "Resume saved and re-exported" }).waitFor({ timeout: 45_000 });
  });
  await flow("exclusions", async (page, go) => {
    await go("/settings");
    await page.getByLabel("Value").first().fill("Flowtest Ltd");
    await page.getByRole("button", { name: "Add exclusion" }).click();
    await toast(page, "Future searches will skip Flowtest Ltd");
    await page.getByRole("row", { name: /Flowtest/ }).getByRole("button", { name: /Remove/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await toast(page, "Removed Flowtest Ltd");
  });
  await flow("follow-up logged", async (page, go) => {
    await go("/followups");
    await page.getByRole("button", { name: "Mark followed up" }).first().click();
    await toast(page, "Follow-up logged");
  });
} finally {
  await browser.close();
  server.stop();
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name}${r.why ? `: ${r.why}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} flows passed`);
process.exit(failed ? 1 : 0);
