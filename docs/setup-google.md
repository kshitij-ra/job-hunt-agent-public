# Google setup: Sheet, service account, Drive (and optionally Gemini)

About 20 minutes, done once. You end up with these values for `.env` (and later
for GitHub/Vercel secrets):

| Variable | From |
|---|---|
| `GOOGLE_SHEET_ID` | §2 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | §1 |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` | §3 |
| `GEMINI_API_KEY` | §4, only if you use Gemini instead of your Claude subscription |

**Why two kinds of Google access?** A *service account* is a robot Google
account. It edits the Sheet, which is shared with it. But Google doesn't let
service accounts store files in a personal Drive (they get "no storage quota"
errors). So files such as resumes and Docs are created **as you**, through a
one-time OAuth consent. That consent is limited to files this app creates; it
never sees the rest of your Drive.

> Google renames Console menus from time to time. If a label below doesn't match
> exactly, use the search bar at the top of the Console and type the page name.

---

## 1. Google Cloud project + service account
1. Go to <https://console.cloud.google.com/> and sign in with the Google account
   that will own the Sheet.
2. Top bar → project picker → **New project**. Name it `job-hunt`, then
   **Create**, then select it.
3. **APIs & Services → Library**. Search for and **Enable** both
   **Google Sheets API** and **Google Drive API**.
4. **IAM & Admin → Service accounts → Create service account**.
   - Name: `sheet-writer` (any name works). **Create and continue**. Skip the optional role
     steps, then **Done**.
5. Click the new service account → **Keys** tab → **Add key → Create new key
   → JSON → Create**. A `.json` file downloads.
   - Note the service account's email, which looks like
     `sheet-writer@<your-project-id>.iam.gserviceaccount.com`.
6. Turn the key into one line for `.env`:
   - macOS / Linux: `base64 -i ~/Downloads/job-hunt-*.json | tr -d '\n'`
   - Windows PowerShell:
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\job-hunt-xxxx.json"))`

   Paste the output as `GOOGLE_SERVICE_ACCOUNT_JSON=` in `.env`.
7. **Delete the downloaded `.json` file** once it's stored. Never commit it;
   `.gitignore` blocks `*service-account*.json` and `credentials*.json`
   anyway.

## 2. The Google Sheet
1. Create a blank sheet at <https://sheets.new>. Name it **Job Hunt**.
2. **Share** → paste the service account email from §1.5 → role **Editor** →
   untick "Notify people" → **Share**.
3. Copy the id from the URL: `https://docs.google.com/spreadsheets/d/<THIS_PART>/edit`.
   Set `GOOGLE_SHEET_ID=` in `.env`.
4. Run `npm run sheet:setup`. It creates the tabs, headers, dropdowns and
   colours, and it is safe to re-run any time.

## 3. Drive access as you (OAuth)
### 3a. Consent screen ("Google Auth Platform")
1. In the same project: **APIs & Services → OAuth consent screen**. This may
   be called **Google Auth Platform**. Click **Get started**.
2. App name: `Job Hunt`. Support email: yours. Audience: **External**.
   Contact email: yours. Agree, then **Create**.
3. **Data access → Add or remove scopes**. Tick
   `https://www.googleapis.com/auth/drive.file` ("See, edit, create and delete
   only the specific Google Drive files you use with this app") → **Update →
   Save**.
4. **Audience → Publish app → Confirm**. The status should read **In
   production**.
   - ⚠️ Don't skip this. In "Testing" mode Google silently expires the token
     after 7 days and the pipeline stops saving files.
   - Because `drive.file` is a non-sensitive scope, Google doesn't require
     verification for an app only you use.
   - If you add a privacy policy link to the consent screen, adapt
     [PRIVACY.md](../PRIVACY.md) (a template) and host your own copy.

### 3b. OAuth client
1. **Clients → Create client → Application type: Desktop app**. Name it
   `Drive access` → **Create**.
2. Copy the **Client ID** and **Client secret** into `.env` as
   `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.

### 3c. Get the refresh token (on your own computer, with a browser)
1. Run `npm run google:auth`.
2. Open the printed URL and pick your account. Google shows "Google hasn't
   verified this app" because it's your own unverified app: click
   **Advanced → Go to Job Hunt (unsafe) → Continue**.
3. The terminal prints a refresh token. Set `GOOGLE_OAUTH_REFRESH_TOKEN=` in
   `.env`.
4. Run `npm run docs:sync`. It creates **Job Hunt/Instructions** in your Drive,
   containing the rubric, search instructions, config, companies and profile
   as Google Docs. Gemini Task reads them from there.

To revoke access later, go to <https://myaccount.google.com/permissions> →
Job Hunt → Remove access.

## 4. Optional: Gemini API key
**Skip this** if you use your Claude subscription (`LLM_PROVIDER=claude-code`,
the default; see [run-on-your-pc.md](run-on-your-pc.md)). Gemini is the
alternative for when you don't have Claude.

1. Set `LLM_PROVIDER=gemini` in `.env`.
2. Go to <https://aistudio.google.com/apikey> → **Create API key** → choose the
   `job-hunt` project.
3. Set `GEMINI_API_KEY=` in `.env`. Leave `GEMINI_MODELS` at its default unless
   `npm run doctor` reports a model as not found.

**Privacy note:** on the free tier, Google may use prompts to improve its
products, and your resume is part of every scoring prompt. Enabling billing on
the project moves you to the paid tier, which doesn't do this. At this volume
the cost is small: one call per scored job, up to
`scoring.max_llm_jobs_per_run` a day. Check Google's current
Gemini API terms before relying on either.

## 5. Optional: Adzuna
1. Get a free key at <https://developer.adzuna.com/signup>.
2. Set `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`. The pipeline skips Adzuna when
   they are unset.

## 6. Check everything
Run `npm run doctor`. It checks the config, your profile placeholders, the
Sheet, the LLM (with one tiny call) and Drive, and says what to fix.

## Where secrets live
- **Local runs:** `.env`. It is git-ignored, so never commit it.
- **GitHub Actions** (scheduled runs): your private repo → Settings → Secrets and
  variables → Actions → New repository secret, with the same names.
- **Vercel** (dashboard): Project → Settings → Environment Variables,
  with the same names.
