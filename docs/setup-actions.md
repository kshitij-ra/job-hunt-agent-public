# GitHub Actions setup (scheduled + on-demand runs)

Optional: the pipeline can also run entirely on your PC
([run-on-your-pc.md](run-on-your-pc.md)). Here it runs on GitHub's free
runners instead, so your PC can be off. Claude still runs on your
subscription, via a token from `claude setup-token`.

> **Use a private copy of the repo**
> ([run-on-your-pc.md §2](run-on-your-pc.md#2-get-the-code)). A filled-in
> `profile/` is personal data, and the Actions logs and artifacts of a public
> repo are public: anyone could read which jobs and companies you're looking at.

Two workflows use the same secrets:

| Workflow | When | What |
|---|---|---|
| `daily.yml` | By hand, or every day at 07:40 IST once you [turn on the schedule](#4-turning-on-and-changing-the-schedule) (it ships commented out); backup slots at 10:13 and 12:47 IST skip if a run already succeeded that day | Discover → liveness check → score → skills tab → materials → learning plans → refresh the Drive "Instructions" docs |
| `on-demand.yml` | From the dashboard, or by hand | `materials` (regenerate with instructions), `render` (re-export an edited resume), `rescore` (after "mark learned"), `govt` (read government notices again) |

A private repo gets 2,000 free Actions minutes a month. A measured daily run
with every source on took **28 minutes**: about 1 minute of setup, 3 of
discovery, 11 of scoring 40 jobs, 6 for 2 resumes, 6 for government jobs. That
is about 870 minutes a month, plus CI (about 2 minutes a push). With the
scraped job sites off, as shipped, discovery is shorter; scoring more jobs per
run takes longer in proportion. Watch Settings → Billing.

`daily.yml` also installs Python 3.11 and JobSpy (`scripts/requirements-jobspy.txt`,
pip-cached) into `.cache/jobspy-venv` and points `JOBSPY_PYTHON` at it, for the
JobSpy sources (LinkedIn, Indeed, Naukri), which are off by default. Nothing to
set up. If that step fails, the run goes on without them (`runs.errors` says "skipped"). `on-demand.yml`
doesn't discover jobs, so it has no Python step.

## 1. Repository secrets
Go to your private GitHub repo → **Settings → Secrets and variables → Actions → New
repository secret**. Use the same names and values as your `.env`:

- `CLAUDE_CODE_OAUTH_TOKEN`: run `claude setup-token` on your PC (Claude Code
  installed and logged in, see [run-on-your-pc.md](run-on-your-pc.md) §1). It
  prints a long-lived token tied to your Claude subscription. It isn't an API
  key, and nothing is billed: usage counts against your plan's limits. When it
  expires (about a year), make a new one and update the secret.
- `GOOGLE_SHEET_ID`
- `GOOGLE_SERVICE_ACCOUNT_JSON`. Paste the base64 form; it's a single line.
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`
- Optional:
  - `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` (not set: Adzuna is skipped)
  - `JOOBLE_API_KEY` (Jooble; free key from jooble.org/api/about) and `INDIANAPI_KEY`
    (indianapi.in; the free plan allows **10 requests a month**, so the source
    sends one per run on its scheduled days and stops at `monthly_cap: 9`).
    Without a key the source is skipped with a note.
  - `GEMINI_API_KEY`, only if you set `LLM_PROVIDER=gemini`
  - `ANTHROPIC_API_KEY`, only if you set `LLM_PROVIDER=anthropic` (a paid key)

## 2. Repository variables (optional, non-secret)
On the **Variables** tab, next to Secrets:

| Variable | Default | Use |
|---|---|---|
| `LLM_PROVIDER` | `claude-code` | Your Claude subscription. `gemini` or `anthropic` switch providers |
| `CLAUDE_CODE_MODEL` | `sonnet` | `opus` for better tailoring (uses your limits faster); a comma list adds fallbacks |
| `CLAUDE_CODE_EFFORT` | `medium` | `low` uses less of your limits |
| `GEMINI_MODELS` | `gemini-flash-latest,gemini-flash-lite-latest` | Change it if a model is retired |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Anthropic model when `LLM_PROVIDER=anthropic` |
| `GOOGLE_DRIVE_FOLDER_ID` | (none) | Same as in `.env`, if you set one there |
| `LLM_MIN_INTERVAL_MS` | `6500` | Gap between Gemini/Anthropic calls; lower it on a paid key |

## 3. Try it
1. **Daily run by hand:** **Actions → daily → Run workflow**. In the "Extra
   flags" box you can type e.g. `--no-materials` or `--limit 5` for a quick
   first run. Open the run to watch the log; the Sheet's `runs` tab gets one
   row per run.
2. **On-demand:** **Actions → on-demand → Run workflow**, pick `rescore`, and
   paste a job id from the Sheet. The dashboard triggers this same workflow
   through `GITHUB_TOKEN` (see [deploy-dashboard.md](deploy-dashboard.md) §2).

## 4. Turning on and changing the schedule
The `schedule:` block in `.github/workflows/daily.yml` ships **commented out**,
so a copy of this repo doesn't start running by itself. In your private copy,
once a run by hand works (§3):
1. Open `.github/workflows/daily.yml` and remove the `#` in front of
   `schedule:` and the `- cron:` lines under it. Keep the indentation: they sit
   under `on:`, next to `workflow_dispatch:`.
2. Commit it to `main`.

To change the time, edit the `cron:` lines. They're in **UTC**: IST is
UTC+5:30, so `10 2 * * *` is 07:40 IST and `40 12 * * *` is 18:10 IST. Avoid
minute `0`; GitHub delays runs at the top of the hour. The later lines are
backups, because GitHub sometimes drops a scheduled run: they skip if one
already succeeded that day.

Things to know:
- Scheduled runs only run from the default branch (`main`).
- GitHub may start a scheduled run 5–30 minutes late at busy times.
- If GitHub ever pauses the workflow (it does so in public repos after 60 days
  with no commits), click **Enable workflow** on the Actions tab.
- When a run fails, GitHub emails you (Settings → Notifications → Actions).

Both workflows share a concurrency group, so a dashboard-triggered run waits
for the daily run to finish instead of writing to the Sheet at the same time.

With `LLM_PROVIDER=claude-code`, each run installs Claude Code
(`npm install -g @anthropic-ai/claude-code`, about 20 seconds), and Claude logs
in with `CLAUDE_CODE_OAUTH_TOKEN`. If your plan's usage limit is reached
mid-run, the run stops calling Claude and the rest waits for the next run
([run-on-your-pc.md §7](run-on-your-pc.md#7-usage-limits-and-what-happens-when-you-hit-one)).
If you also scheduled the pipeline on your PC, remove that schedule so the two
don't both run.
