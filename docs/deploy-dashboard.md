# Deploy the dashboard (Vercel + your domain + Google sign-in)

About 25 minutes. Free on Vercel's Hobby plan (personal use). You end up with
`https://jobs.<yourdomain>` that only your Google account can open, and that
redeploys automatically whenever `main` changes.

Do [setup-google.md](setup-google.md) first: the dashboard reads the same
Sheet and Drive.

**Optional.** `npm run app` already gives you the dashboard on your own PC,
with no deployment ([run-on-your-pc.md](run-on-your-pc.md) §6). Deploy to
Vercel when you want it on your phone too.

## 1. Google sign-in client (separate from the Drive client)
1. Open <https://console.cloud.google.com/> → your `job-hunt` project.
2. Go to **APIs & Services → OAuth consent screen / Google Auth Platform**. It
   already exists from setup-google §3. Under **Data access**, add the scopes
   `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`, then
   **Save**.
3. Go to **Clients → Create client → Application type: Web application**. Name
   it `Dashboard sign-in`.
   - **Authorized redirect URIs.** Add both:
     - `https://jobs.<yourdomain>/api/auth/callback/google`
     - `http://localhost:3000/api/auth/callback/google` (for local runs)
   - **Create**, then copy the **Client ID** and **Client secret**.

## 2. GitHub token
The dashboard uses this to regenerate materials, re-score, and commit "skill
learned" entries.

1. Go to <https://github.com/settings/personal-access-tokens/new> (fine-grained).
2. Name it, e.g. `dashboard`. Set an expiration (up to a year; put a
   reminder in your calendar).
3. **Repository access → Only select repositories →** your private copy of this
   repo.
4. **Permissions → Repository:** **Actions: Read and write** and **Contents:
   Read and write**. Leave everything else at No access.
5. **Generate token**, then copy it.

## 3. Deploy on Vercel
1. Sign in at <https://vercel.com> with GitHub. Choose **Add New → Project**,
   then **Import** your private copy of this repo
   ([run-on-your-pc.md §2](run-on-your-pc.md#2-get-the-code)). Allow Vercel access
   to it if asked.
2. Framework: **Next.js** (auto-detected). Leave the build settings at their
   defaults.
3. **Environment Variables.** Add these, for Production and Preview:

   | Name | Value |
   |---|---|
   | `AUTH_SECRET` | Random secret: run `openssl rand -base64 32`, or use <https://generate-secret.vercel.app/32> |
   | `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | From §1 |
   | `ALLOWED_EMAILS` | Your Gmail address; comma-separate if you want to allow more than one |
   | `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` | Same as your `.env` |
   | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` | Same as your `.env` (the Drive client) |
   | `GOOGLE_DRIVE_FOLDER_ID` | Only if you set it in your `.env` |
   | `GITHUB_TOKEN` | From §2 |
   | `GITHUB_REPO` | `<your-github-username>/<your-private-repo>` |

4. **Deploy.** When it finishes, open the `*.vercel.app` URL. You should see
   the sign-in page.

## 4. Custom domain: `jobs.<yourdomain>`
1. In Vercel, open the project → **Settings → Domains → Add**. Enter
   `jobs.<yourdomain>`, then **Add**.
2. Vercel shows the **CNAME** record to create. Copy the exact value it shows
   (often `cname.vercel-dns.com`, sometimes a project-specific host).
3. Create that record at your registrar. In every case the type is **CNAME**,
   the name/host is **`jobs`** (not the full domain), and the value/target is
   the one Vercel showed.

   **GoDaddy**
   1. **My Products → (your domain) → DNS → Manage DNS → Add New Record.**
   2. Type **CNAME**, Name `jobs`, Value `<vercel target>`, TTL **1 hour**.
   3. **Save.**

   **Namecheap**
   1. **Domain List → Manage → Advanced DNS → Add New Record.**
   2. **CNAME Record**, Host `jobs`, Value `<vercel target>`, TTL **Automatic**.
   3. Click the ✓ to save.

   **Hostinger**
   1. **Domains → (your domain) → DNS / Nameservers → DNS records.**
   2. Type **CNAME**, Name `jobs`, Target `<vercel target>`, TTL default.
   3. **Add Record.**

   **BigRock / ResellerClub**
   1. **Manage Orders → (domain) → DNS Management → Manage DNS → CNAME Records
      → Add CNAME Record.**
   2. Host `jobs`, Value `<vercel target>`.
   3. **Add Record.**

   **Any other registrar:** find "DNS records" or "Zone editor" and add the
   same CNAME.

4. Wait 5–60 minutes. Vercel's Domains page turns green and issues the HTTPS
   certificate automatically. To check from a terminal, run
   `nslookup -type=CNAME jobs.<yourdomain>`; it should print the Vercel
   target.
5. Make sure the redirect URI in §1 uses this domain. Then visit
   `https://jobs.<yourdomain>` and sign in with your Google account. Any other
   account gets "This Google account isn't allowed."

> If your domain uses Cloudflare DNS, add the same CNAME there and set it to
> **DNS only** (grey cloud) unless you set up §5.

## 5. Optional: Cloudflare Access as an extra layer
Google sign-in alone already restricts the dashboard to your email. If you also
want Cloudflare's login wall in front of the site (defence in depth, plus
one-time-PIN logins), you can stack it. No code changes are needed.

1. Move your domain's DNS to Cloudflare. Add the domain on Cloudflare (free
   plan) and change the nameservers at your registrar to the two Cloudflare
   gives you.
2. In Cloudflare DNS, add `CNAME jobs → <vercel target>` and set it to
   **Proxied** (orange cloud).
3. Go to **Zero Trust → Access → Applications → Add an application →
   Self-hosted.**
   - Application domain: `jobs.<yourdomain>`.
   - Policy: **Allow**, Include → **Emails** → your email.
   - Save.
4. Visitors now pass Cloudflare Access first, then Google sign-in.
   - The `*.vercel.app` URL isn't behind Cloudflare, but it is still protected
     by Google sign-in.
   - In Vercel → Settings → Deployment Protection, you can also require Vercel
     authentication for that URL.

**Why Google sign-in is the default:** it works with any DNS provider, needs no
nameserver change, and protects every URL of the deployment, including
`*.vercel.app`. Cloudflare Access only protects traffic that goes through
Cloudflare.

## 6. Run the dashboard locally (optional)
```bash
cp .env.example .env    # fill in the values above
npm run dev             # http://localhost:3000
```
Without a Google sign-in client, set `AUTH_DISABLED=true` in `.env` to skip
login. This is local only: it is ignored on Vercel, where the `VERCEL` variable
is always set.

## What each dashboard action needs
| Action | Needs |
|---|---|
| View, filter, edit status, scores and notes; exclusions; follow-ups; CSV | Sheet variables |
| Resume preview, edit + re-export (rendered on Vercel, no AI) | Sheet and Drive variables |
| Generate or regenerate materials, re-score, "mark learned" (commits to `experience-bank.md`) | Plus `GITHUB_TOKEN` and `GITHUB_REPO`, and the repo secrets from [setup-actions.md](setup-actions.md) (including `CLAUDE_CODE_OAUTH_TOKEN`) for the workflow that does the work. If the pipeline runs only on your PC, use `npm run app` there for these buttons instead ([run-on-your-pc.md](run-on-your-pc.md)) |
