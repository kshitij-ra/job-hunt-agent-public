# Run it with your Claude subscription (free, no API key)

The AI is **Claude, through your Claude Pro or Max subscription**. The
pipeline runs the [Claude Code](https://code.claude.com/docs/en/setup) app in
its non-interactive mode (`claude -p`), and Claude Code uses the account
you're logged in with. There's no API key and no extra cost. Every call counts
against your plan's usage limits, like your chats and other Claude Code use.

There are two ways to run it. Both are free:

| | **A. Everything on your PC** (this guide) | **B. In GitHub's cloud** ([§8](#8-optional-run-in-githubs-cloud-instead)) |
|---|---|---|
| Daily run | Your PC's scheduler, 07:40; catches up when you log in | GitHub Actions, 07:40 IST once you turn the schedule on; PC can be off |
| Dashboard | `npm run app` → http://localhost:3000, on this PC only | Vercel at `jobs.<yourdomain>`, phone and laptop |
| Claude login | Your normal Claude Code login | A token from `claude setup-token`, saved as a GitHub secret |
| Government sites | Reached from India (more of them answer) | Some refuse GitHub's servers |

Start with A. Once it works, B only adds secrets on GitHub and Vercel.

---

## 1. Install the tools (~10 min)
1. [Node.js 22 or newer](https://nodejs.org) and [Git](https://git-scm.com).
2. **Claude Code**, with the native installer (setup guide:
   https://code.claude.com/docs/en/setup):
   - **Windows (PowerShell):** `irm https://claude.ai/install.ps1 | iex`
   - **macOS / Linux:** `curl -fsSL https://claude.ai/install.sh | bash`
3. Log in once. Run `claude`, choose your **Claude account (subscription)**,
   finish the login in the browser, then type `/exit`.
4. Check it: `claude auth status` should say `"loggedIn": true`.
5. Optional, only if you switch on the JobSpy sources (LinkedIn, Indeed,
   Naukri; see §3): [Python 3.11+](https://www.python.org),
   then, in the project folder (after §2):
   - **Windows:** `py -3.11 -m venv .cache\jobspy-venv` then
     `.cache\jobspy-venv\Scripts\pip install -r scripts\requirements-jobspy.txt`
   - **macOS / Linux:** `python3 -m venv .cache/jobspy-venv` then
     `.cache/jobspy-venv/bin/pip install -r scripts/requirements-jobspy.txt`

   The pipeline finds that venv on its own (or set `JOBSPY_PYTHON` to another
   Python with `python-jobspy`). Without it those three sources are skipped
   with a note; everything else works.

> **Windows:** if you installed Claude Code with `npm install -g`, the command
> is `claude.cmd`, which the pipeline can't start directly. Use the native
> installer above, or set `CLAUDE_BIN` in `.env` to the full path of
> `claude.exe`.

## 2. Get the code
```bash
git clone https://github.com/kshitij-ra/job-hunt-agent-public.git job-hunt
cd job-hunt
npm install
cp .env.example .env
```
`.env` already says `LLM_PROVIDER=claude-code`. Nothing else in the LLM
section needs a value.

**Keep your copy private.** Once you fill in `profile/`, this folder holds
personal data. To back it up, or to use GitHub Actions or Vercel, create an
empty **private** repository on GitHub and point `origin` at it:
```bash
git remote rename origin upstream
git remote add origin https://github.com/<you>/<your-private-repo>.git
git push -u origin main
```
Don't use GitHub's **Fork** button for this: a fork of a public repository is
always public.

## 3. Your profile and search settings
Follow [README §2–3](../README.md#2-tell-it-about-you-the-most-important-step):
fill in `profile/`, adjust `config/config.yaml` and `config/companies.yaml`,
and try `npm run daily -- --dry-run`. A dry run with Claude Code installed
also scores 3 jobs, so you can see what the scores look like.

`config/companies.yaml` comes with about 100 companies as examples: remove the
ones you don't want and add your own with
`npm run companies:resolve -- "Name"`. The sources that scrape a job site
(JobSpy, Instahyre, Cutshort, Foundit, Internshala, YC jobs, Arc.dev, Built In,
Wellfound and FreeJobAlert) are **switched off** in `config/config.yaml`. Read a
site's terms of service before you set its `enabled` to `true`
(`govt.sources.freejobalert` for FreeJobAlert).

## 4. Connect Google (~15 min)
Follow [setup-google.md](setup-google.md) §1–3: a service account for the
Sheet, and Drive access as you. **Skip §4 (Gemini key)**; you don't need it.
`npm run google:auth` opens a browser on this PC, which is why setup happens
here.

Then:
```bash
npm run sheet:setup            # tabs, headers, dropdowns
npm run doctor                 # look for ✅ Claude Code CLI and ✅ LLM (claude-code)
npm run docs:sync              # rubric, instructions and profile → Drive
npm run daily -- --limit 5     # first real run: 5 jobs scored
```
Open the Sheet and check the scores and reasons. If they look right, run
`npm run daily` without `--limit`.

## 5. Run it every day
```bash
npm run schedule               # or: npm run schedule -- --at 06:30
```
This prints the commands for **your** system (Windows Task Scheduler, macOS
launchd or Linux cron), with this folder's real paths filled in. It installs
nothing itself: you paste the commands, so you can see what you add.

- **Two triggers:** the time of day, plus a catch-up when you log in (or the
  Mac wakes) in case the PC was off. `npm run daily:scheduled` makes sure the
  pipeline runs at most once a day.
- **Logs:** `.cache/logs/daily-<date>.log`, kept for 30 days.
- **Test it now:** the printed "Test it now" command, or
  `npm run daily:scheduled -- --force`.

A full run takes about 20–40 minutes, mostly waiting on Claude (10–30 s per
call). The PC must be on and you must be logged in, but no terminal needs to
be open. On Windows a console window shows while it runs; leave it alone and
it closes by itself.

## 6. The dashboard on your PC
```bash
npm run app
```
Open http://localhost:3000. Stop it with Ctrl+C.
- **Only this computer can open it.** It listens on 127.0.0.1, so sign-in is
  off.
- **Buttons run here** (`RUNNER=local`): Generate, Regenerate, Re-score, Read
  again and Mark learned start the scripts on this PC with your Claude login.
  Results appear in a minute or two; refresh the page. Logs are in
  `.cache/logs/on-demand-*.log`.
- **Mark learned** adds the entry to your local `profile/experience-bank.md`.
  Commit and push it if you also use GitHub Actions (B).
- **One run at a time:** if the daily run is going when you press a button,
  the button's run waits for it ("Waiting for daily … to finish" in its log).
  The same goes for commands you type.

Want the dashboard on your phone too? Deploy it to Vercel
([deploy-dashboard.md](deploy-dashboard.md)). Reading, statuses, notes,
approvals and exclusions all work there. Its AI buttons need B, or they show
the command to run on your PC.

## 7. Usage limits, and what happens when you hit one
The settings in `config/config.yaml` cap what one run can use:
- **scoring:** one call per job, up to `scoring.max_llm_jobs_per_run`;
- **materials:** about 5 calls per job (draft, review, maybe a repair, cover
  letter, screening answers), for up to `materials.max_per_run` jobs (0 = off;
  the dashboard's buttons still work);
- **learning plans:** one call each, up to
  `materials.max_learning_plans_per_run` (0 = off);
- **salary lookups:** one call each, up to `ctc.max_lookups_per_run`;
- **government notices:** one call each, up to `govt.max_checks_per_run`.

The default is **Sonnet** at **medium** effort; `scoring.model` and
`scoring.effort` can set a different one for scoring only. Each call sends only the
rubric, your profile and one job. It doesn't send Claude Code's own
instructions, any tools or a chat history.

**If a limit is reached mid-run:**
- the run stops using Claude and does everything else (Sheet updates,
  liveness, government deadlines);
- jobs it didn't get to stay unscored, or keep `materials_status` `none`, so
  the next run picks them up;
- nothing is marked failed, and the `runs` tab says
  `scoring stopped: Claude usage limit reached …`.

| To… | Set |
|---|---|
| use less | Lower `scoring.max_llm_jobs_per_run`, `materials.max_per_run` and `govt.max_checks_per_run` in `config/config.yaml`; or `CLAUDE_CODE_EFFORT=low` |
| get better tailoring | `CLAUDE_CODE_MODEL=opus` (uses your limits faster). A comma list adds fallbacks: `opus,sonnet` |
| avoid clashing with your own Claude use | Schedule it for a time you're not chatting, e.g. early morning (`npm run schedule -- --at 06:30`) |

### What each call looks like
Each call is a fresh, isolated `claude -p` session:
- **System prompt:** ours replaces Claude Code's.
- **Tools:** none. When reading a government PDF, only `Read`, limited to
  a temporary folder that holds the one PDF.
- **Isolation:** `--safe-mode`, so your own CLAUDE.md, hooks, plugins and
  MCP servers are not loaded. It also runs in an empty temporary folder.
- **Nothing is saved:** no transcript is kept (`--no-session-persistence`).
- **Answers are checked twice:** `--json-schema` makes Claude Code check the
  answer against the expected shape, then the pipeline checks it again.
- **No API key:** an `ANTHROPIC_API_KEY` in your environment is never passed
  on, so the subscription is always what's used.

**Privacy:** your profile and the job descriptions go to Anthropic under your
plan's privacy settings. Check claude.ai → Settings → Privacy for whether
your conversations may be used to improve the models.

**Fair use:** this is Claude Code's documented non-interactive mode, run by
you, on your computer, for your own job search. Don't use one subscription
to run this for other people.

## 8. Optional: run in GitHub's cloud instead
Same pipeline and same subscription. GitHub runs it, so your PC can be off,
and the Vercel dashboard's buttons work from your phone.
1. On your PC: `claude setup-token`. It opens a browser and prints a
   long-lived token tied to your subscription. Treat it like a password.
2. In your **private** copy (§2), follow [setup-actions.md](setup-actions.md).
   Add the token as the repository secret `CLAUDE_CODE_OAUTH_TOKEN`, plus the Google secrets. The
   workflows install Claude Code on each run. The daily schedule ships commented
   out; [setup-actions.md §4](setup-actions.md#4-turning-on-and-changing-the-schedule)
   shows how to turn it on.
3. Deploy the dashboard: [deploy-dashboard.md](deploy-dashboard.md), with
   `GITHUB_TOKEN` and `GITHUB_REPO` so its buttons start GitHub runs. Leave
   `RUNNER` unset there.
4. Turn off the PC schedule if you set one (the "Remove it" command printed by
   `npm run schedule`), so the two don't both run.

Usage counts against the same plan limits. When the token expires (about a
year), run `claude setup-token` again and update the secret.

## 9. Troubleshooting
| Problem | Fix |
|---|---|
| `doctor`: Claude Code CLI not found | Install it (§1), open a new terminal, or set `CLAUDE_BIN` to its full path |
| "Claude Code isn't logged in" | Run `claude` and log in (§1). In Actions: re-create `CLAUDE_CODE_OAUTH_TOKEN` |
| "Claude usage limit reached" | Nothing to fix: the rest waits for the next run. Use less (§7) if it happens daily |
| The scheduled run didn't happen | Look at `.cache/logs/`. Windows: Task Scheduler → JobHuntDaily → History. macOS: `launchctl print gui/$(id -u)/com.jobhunt.daily`. Linux: `grep CRON /var/log/syslog` |
| "Waiting for … to finish" | Normal: another run is going. If nothing is running (after a crash), the lock is taken over automatically; you can also delete `.cache/pipeline.lock` |
| `runs.errors`: "jobspy_…: skipped (no Python with JobSpy…)" | You switched on a JobSpy source without Python: create the venv (§1 step 5) or switch it off |
| `runs.errors`: "jobspy_…: blocked today" | The site refused this IP for now (403/406/429). Nothing to do; it tries again tomorrow. If it happens every day, lower that source's `results_wanted` or give it fewer `days` in `config.yaml` |
| A dashboard button did nothing | Its log is the newest `.cache/logs/on-demand-*.log` |
| Scores look off | Tune `rubric.md` (bump its Version) and re-score from the dashboard, or `npm run score -- --ids …` |
