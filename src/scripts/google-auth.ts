/**
 * npm run google:auth
 *
 * One-time: lets this app write to YOUR Google Drive. Opens a consent URL,
 * catches the redirect on a temporary local web server, and prints a refresh
 * token to store as GOOGLE_OAUTH_REFRESH_TOKEN (in .env, GitHub secrets and
 * Vercel). Requires GOOGLE_OAUTH_CLIENT_ID / _SECRET of a "Desktop app" OAuth
 * client (docs/setup-google.md §3).
 *
 * Run it on your own computer (it needs a browser). The token keeps working
 * as long as the OAuth consent screen is "In production" — in "Testing" mode
 * Google expires it after 7 days.
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DRIVE_SCOPES, oauthClient } from "../lib/drive";

async function main() {
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  const redirect = `http://127.0.0.1:${port}`;
  const o = oauthClient();
  const url = o.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: DRIVE_SCOPES, redirect_uri: redirect });
  console.log(`\n1. Open this URL in your browser and allow access:\n\n${url}\n\n2. Waiting for Google to redirect back…`);

  const code = await new Promise<string>((resolve, reject) => {
    server.on("request", (req, res) => {
      const u = new URL(req.url ?? "/", redirect);
      const c = u.searchParams.get("code");
      const err = u.searchParams.get("error");
      res.end(c ? "Done. You can close this tab and return to the terminal." : `Authorization failed: ${err}`);
      if (c) resolve(c);
      else if (err) reject(new Error(err));
    });
  });
  server.close();
  const { tokens } = await o.getToken({ code, redirect_uri: redirect });
  if (!tokens.refresh_token) {
    throw new Error("Google returned no refresh token. Remove the app at https://myaccount.google.com/permissions and run again.");
  }
  console.log(`\n3. Success. Save this as GOOGLE_OAUTH_REFRESH_TOKEN (keep it secret):\n\n${tokens.refresh_token}\n`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
