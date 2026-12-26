#!/usr/bin/env node
// A stand-in for the Claude Code CLI (`claude -p`) for the e2e harness: it
// checks the flags src/lib/llm.ts sends, then answers like the real CLI's
// --output-format json, with the same fake answers as the fake Gemini.
// run.mjs points CLAUDE_BIN at this file.
import { readFileSync } from "node:fs";
import { fakeClaude } from "./mock-google.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const fail = (msg) => {
  console.log(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, result: `fake-claude: ${msg}` }));
  process.exit(1);
};

if (args.includes("--version")) {
  console.log("0.0.0 (fake Claude Code)");
  process.exit(0);
}
if (args[0] === "auth" && args[1] === "status") {
  console.log(JSON.stringify({ loggedIn: true, authMethod: "fake" }));
  process.exit(0);
}
for (const f of ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) if (!args.includes(f)) fail(`missing ${f}`);
if (opt("--output-format") !== "json") fail("--output-format must be json");
if (!opt("--json-schema")) fail("no --json-schema");
// Tools: none, Read (a PDF), or exactly WebSearch + WebFetch for the CTC lookup.
const tools = opt("--tools");
const web = tools === "WebSearch,WebFetch";
if (tools !== "" && tools !== "Read" && !web) fail(`unexpected --tools ${tools}`);
if (web && (opt("--allowedTools") !== tools || !Number(opt("--max-turns")))) fail("a web call needs --allowedTools WebSearch,WebFetch and --max-turns");
if (process.env.ANTHROPIC_API_KEY) fail("ANTHROPIC_API_KEY must not reach the CLI");
JSON.parse(opt("--json-schema"));
const system = readFileSync(opt("--system-prompt-file"), "utf8");

let prompt = "";
process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", () => {
  const [kind, data] = fakeClaude(system, prompt);
  // Web tools only for the CTC lookup, whose prompt is company + title + city (never a JD).
  if (web !== (kind === "ctc")) fail(`web tools ${web ? "given to" : "missing from"} a ${kind} call`);
  if (kind === "ctc" && (prompt.length > 1000 || !prompt.includes("<role>"))) fail("the CTC prompt must be the short <role> block only");
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify(data), structured_output: data, modelUsage: { "fake-claude": {} } }));
});
