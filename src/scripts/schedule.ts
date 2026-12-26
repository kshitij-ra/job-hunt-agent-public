/**
 * npm run schedule [-- --at 07:40]
 *
 * Prints the commands that make this computer run the daily pipeline every
 * day, for your operating system, with this repo's real paths filled in.
 * It changes nothing itself: you paste them, so you can see what you install.
 *
 * Each schedule has two triggers: a time of day, and a catch-up when you log
 * in (or wake the Mac) in case the PC was off at that time. `npm run
 * daily:scheduled` makes sure the pipeline still runs at most once a day.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { env, loadEnv } from "../lib/env";
import { REPO_ROOT } from "../lib/paths";

loadEnv();
const at = process.argv.includes("--at") ? process.argv[process.argv.indexOf("--at") + 1] : "07:40";
const m = at?.match(/^(\d{1,2}):(\d{2})$/);
if (!m) {
  console.error('Use --at HH:MM, e.g. --at 07:40');
  process.exit(1);
}
const [hour, minute] = [Number(m[1]), Number(m[2])];
const node = process.execPath;
const tsx = join(REPO_ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const script = join(REPO_ROOT, "src", "scripts", "scheduled.ts");
const label = "JobHuntDaily";

/** Where `claude` lives, so a scheduler with a minimal PATH (cron, launchd) finds it. */
function claudeDir(): string | null {
  const bin = env("CLAUDE_BIN") ?? "claude";
  if (bin.includes("/") || bin.includes("\\")) return dirname(bin);
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" });
  const first = r.stdout?.split(/\r?\n/).find(Boolean);
  return r.status === 0 && first ? dirname(first.trim()) : null;
}

const claude = claudeDir();
if (!claude && (env("LLM_PROVIDER") ?? "claude-code") === "claude-code") {
  console.log("⚠️  The Claude Code CLI isn't on your PATH. Install it and log in first (docs/run-on-your-pc.md), then run this again.\n");
}
const path = [...new Set([dirname(node), ...(claude ? [claude] : []), "/usr/local/bin", "/usr/bin", "/bin"])].join(":");

console.log(`Daily run at ${at} (your computer's local time), plus a catch-up when you log in if the PC was off.\n`);

if (process.platform === "win32") {
  const ps = (s: string) => s.replace(/'/g, "''");
  console.log("Windows: open PowerShell (no admin needed) and paste:\n");
  console.log(
    [
      `$action  = New-ScheduledTaskAction -Execute '${ps(node)}' -Argument '"${ps(tsx)}" "${ps(script)}"' -WorkingDirectory '${ps(REPO_ROOT)}'`,
      `$daily   = New-ScheduledTaskTrigger -Daily -At ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      `$logon   = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\\$env:USERNAME"`,
      `$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3)`,
      `Register-ScheduledTask -TaskName '${label}' -Action $action -Trigger $daily,$logon -Settings $settings -Description 'Job hunt: daily pipeline'`,
    ].join("\n"),
  );
  console.log(`\nTest it now:   Start-ScheduledTask -TaskName '${label}'`);
  console.log(`Remove it:     Unregister-ScheduledTask -TaskName '${label}' -Confirm:$false`);
  console.log("It runs while you're logged in. Check Task Scheduler → Task Scheduler Library → JobHuntDaily for the last result.");
} else if (process.platform === "darwin") {
  const plist = join(homedir(), "Library", "LaunchAgents", "com.jobhunt.daily.plist");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.jobhunt.daily</string>
  <key>ProgramArguments</key><array><string>${node}</string><string>${tsx}</string><string>${script}</string></array>
  <key>WorkingDirectory</key><string>${REPO_ROOT}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${path}</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer></dict>
  <key>RunAtLoad</key><true/>
</dict></plist>`;
  console.log("macOS: paste into Terminal:\n");
  console.log(`mkdir -p ~/Library/LaunchAgents\ncat > '${plist}' <<'PLIST'\n${xml}\nPLIST\nlaunchctl bootstrap gui/$(id -u) '${plist}'`);
  console.log(`\nTest it now:   launchctl kickstart gui/$(id -u)/com.jobhunt.daily`);
  console.log(`Remove it:     launchctl bootout gui/$(id -u)/com.jobhunt.daily && rm '${plist}'`);
  console.log("If the Mac was asleep at that time, launchd runs it when it wakes; RunAtLoad covers log-in.");
} else {
  const cmd = `cd '${REPO_ROOT}' && '${node}' '${tsx}' '${script}' >/dev/null 2>&1`;
  console.log("Linux: run `crontab -e` and add these lines:\n");
  console.log(`PATH=${path}\n${minute} ${hour} * * * ${cmd}\n@reboot sleep 120 && ${cmd}`);
  console.log("\nTest it now:   npm run daily:scheduled");
}
console.log(`\nLogs: ${join(REPO_ROOT, ".cache", "logs")}  (one file per day)`);
