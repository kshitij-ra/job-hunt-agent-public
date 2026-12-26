/**
 * Running on your own PC: the Claude Code provider (`claude -p` with your
 * subscription), the pipeline lock, and the dashboard's local runner.
 * A tiny fake CLI stands in for `claude`; nothing calls the real one.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { claudeCodeArgs, isLlmUnavailable, LlmUnavailableError, mainModel, readClaudeCodeResult } from "../src/lib/llm";
import { onDemandCommand } from "../src/lib/runner";

const Schema = z.object({ score: z.number(), reason: z.string() });

it("names the model that wrote the answer, not the CLI's internal Haiku step", () => {
  expect(mainModel({ "claude-haiku-5-5": { outputTokens: 25 }, "claude-sonnet-5-5": { outputTokens: 1024 } })).toBe("claude-sonnet-5-5");
  expect(mainModel(undefined)).toBeUndefined();
});

describe("claude-code command line", () => {
  const base = { models: ["sonnet"], effort: "medium", systemFile: "/tmp/s.md", schema: { type: "object" } };
  it("runs an isolated, tool-less print-mode session", () => {
    const a = claudeCodeArgs({ ...base, withPdf: false });
    for (const f of ["-p", "--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) expect(a).toContain(f);
    expect(a[a.indexOf("--output-format") + 1]).toBe("json");
    expect(a[a.indexOf("--tools") + 1]).toBe("");
    expect(a[a.indexOf("--system-prompt-file") + 1]).toBe("/tmp/s.md");
    expect(JSON.parse(a[a.indexOf("--json-schema") + 1])).toEqual({ type: "object" });
    expect(a).not.toContain("--allowedTools");
    expect(a).not.toContain("--fallback-model");
  });
  it("allows only Read when there's a PDF, and passes fallback models", () => {
    const a = claudeCodeArgs({ ...base, models: ["opus", "sonnet", "fable"], withPdf: true });
    expect(a[a.indexOf("--tools") + 1]).toBe("Read");
    expect(a[a.indexOf("--allowedTools") + 1]).toBe("Read");
    expect(a[a.indexOf("--model") + 1]).toBe("opus");
    expect(a[a.indexOf("--fallback-model") + 1]).toBe("sonnet,fable");
  });
});

describe("claude-code results", () => {
  it("prefers structured_output, falls back to the result text", () => {
    expect(readClaudeCodeResult({ subtype: "success", structured_output: { score: 80, reason: "x" } }, Schema)).toEqual({ score: 80, reason: "x" });
    expect(readClaudeCodeResult({ subtype: "success", result: '```json\n{"score": 1, "reason": "y"}\n```' }, Schema)).toEqual({ score: 1, reason: "y" });
  });
  it("rejects output that doesn't match the schema", () => {
    expect(() => readClaudeCodeResult({ subtype: "success", structured_output: { score: "high" } }, Schema)).toThrow();
  });
  it("turns a usage limit or a missing login into LlmUnavailableError", () => {
    const limit = () => readClaudeCodeResult({ is_error: true, subtype: "success", result: "You've hit your limit · resets 3pm (Asia/Calcutta)" }, Schema);
    expect(limit).toThrow(LlmUnavailableError);
    expect(limit).toThrow(/next run/);
    expect(() => readClaudeCodeResult({ is_error: true, result: "boom", api_error_status: 429 }, Schema)).toThrow(LlmUnavailableError);
    expect(() => readClaudeCodeResult({ is_error: true, result: "Not logged in · Please run /login" }, Schema)).toThrow(/isn't logged in/);
  });
  it("treats other errors as ordinary (retryable) errors", () => {
    let err: unknown;
    try {
      readClaudeCodeResult({ is_error: true, subtype: "error_during_execution", result: "API Error: 529 overloaded" }, Schema);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect(isLlmUnavailable(err)).toBe(false);
  });
});

describe("claude-code provider with a fake CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const calls = join(dir, "calls.txt");
  const bin = join(dir, "claude.mjs");
  const saved = { ...process.env };
  beforeAll(() => {
    // Records each call, then answers according to FAKE_MODE.
    writeFileSync(
      bin,
      `import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const system = readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf8");
  appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ system, input, key: process.env.ANTHROPIC_API_KEY ?? null, blank: "CLAUDE_CODE_OAUTH_TOKEN" in process.env, pdf: args.includes("Read") }) + "\\n");
  const mode = process.env.FAKE_MODE;
  if (mode === "limit") console.log(JSON.stringify({ type: "result", is_error: true, subtype: "success", result: "Claude AI usage limit reached" }));
  else console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, structured_output: { score: 70, reason: "ok" }, modelUsage: { "claude-sonnet-x": {} } }));
});
`,
    );
    Object.assign(process.env, { LLM_PROVIDER: "claude-code", CLAUDE_BIN: bin, ANTHROPIC_API_KEY: "sk-should-not-leak", CLAUDE_CODE_OAUTH_TOKEN: "" });
  });
  afterAll(() => {
    process.env = saved;
  });
  const lines = () => (existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

  it("sends the prompt on stdin and the system prompt as a file, without the API key or blank vars", async () => {
    const { getLLM } = await import("../src/lib/llm");
    const r = await getLLM().generateJSON({ system: "RUBRIC", prompt: "JOB", schema: Schema, pdf: Buffer.from("%PDF-1.4") });
    expect(r).toEqual({ data: { score: 70, reason: "ok" }, model: "claude-sonnet-x" });
    const [call] = lines();
    expect(call.system).toBe("RUBRIC");
    expect(call.input).toMatch(/document\.pdf[\s\S]*JOB$/);
    expect(call).toMatchObject({ key: null, blank: false, pdf: true });
  });

  it("stops calling the CLI after a usage limit", async () => {
    const { getLLM } = await import("../src/lib/llm");
    process.env.FAKE_MODE = "limit";
    const before = lines().length;
    await expect(getLLM().generateJSON({ system: "s", prompt: "p", schema: Schema })).rejects.toThrow(LlmUnavailableError);
    delete process.env.FAKE_MODE;
    // The next call fails fast without starting the CLI: the rest waits for the next run.
    await expect(getLLM().generateJSON({ system: "s", prompt: "p", schema: Schema })).rejects.toThrow(/usage limit/);
    expect(lines().length).toBe(before + 1);
  });
});

describe("pipeline lock", () => {
  const root = mkdtempSync(join(tmpdir(), "lock-root-"));
  // No timing guesses: b starts only once a holds the lock, and a lets go only once b has
  // said it is waiting (or after a safety limit). A slow start (tsx cold after a machine
  // restart) can then neither reorder the two nor let a finish before b tries.
  const marker = join(root, "b-waiting");
  const script = (name: string, wait: boolean) => `
    process.env.REPO_ROOT = ${JSON.stringify(root)};
    const { existsSync } = await import("node:fs");
    const { withPipelineLock } = await import(${JSON.stringify(pathToFileURL(join(process.cwd(), "src", "lib", "lock.ts")).href)});
    await withPipelineLock(${JSON.stringify(name)}, async () => {
      console.log("start ${name} " + Date.now());
      if (${wait}) { const stop = Date.now() + 20000; while (!existsSync(${JSON.stringify(marker)}) && Date.now() < stop) await new Promise((r) => setTimeout(r, 20)); }
      console.log("end ${name} " + Date.now());
    }, { pollMs: 50 });`;
  const run = (name: string, wait: boolean, onOut?: (out: string) => void) =>
    new Promise<string>((resolve) => {
      const p = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script(name, wait)], { cwd: process.cwd() });
      let out = "";
      const add = (d: Buffer) => {
        out += d;
        onOut?.(out);
      };
      p.stdout.on("data", add);
      p.stderr.on("data", add);
      p.on("close", () => resolve(out));
    });
  const times = (out: string, what: string) => Number(out.match(new RegExp(`${what} (\\d+)`))?.[1]);

  it("runs two pipeline processes one after the other", async () => {
    let bRun: Promise<string> | undefined;
    const a = await run("a", true, (out) => {
      if (!bRun && /start a/.test(out)) {
        bRun = run("b", false, (o) => {
          if (/Waiting for a/.test(o)) writeFileSync(marker, "1");
        });
      }
    });
    const b = await bRun!;
    expect(times(a, "start a")).toBeGreaterThan(0);
    expect(times(b, "start b")).toBeGreaterThanOrEqual(times(a, "end a"));
    expect(b).toMatch(/Waiting for a/);
    expect(existsSync(join(root, ".cache", "pipeline.lock"))).toBe(false);
  }, 60_000);

  it("takes over a lock left by a process that is gone", async () => {
    writeFileSync(join(root, ".cache", "pipeline.lock"), JSON.stringify({ pid: 2 ** 22 + 12345, name: "crashed", started: "2026-01-01" }));
    const out = await run("c", false);
    expect(out).toMatch(/stale lock from crashed/);
    expect(out).toMatch(/end c/);
  }, 30_000);
});

describe("local runner", () => {
  it("runs the same scripts as on-demand.yml", () => {
    expect(onDemandCommand("materials", ["a", "b"], "shorter")).toEqual({ script: "materials", args: ["--ids", "a,b", "--instructions", "shorter"] });
    expect(onDemandCommand("render", ["a"])).toEqual({ script: "materials", args: ["--ids", "a", "--render-only"] });
    expect(onDemandCommand("rescore", ["a"])).toEqual({ script: "daily", args: ["--no-discover", "--ids", "a"] });
    expect(onDemandCommand("govt", ["g_1"])).toEqual({ script: "govt", args: ["--ids", "g_1"] });
    expect(onDemandCommand("gemini", ["/tmp/t.md"])).toEqual({ script: "import-gemini", args: ["--file", "/tmp/t.md"] });
    expect(onDemandCommand("gemini", ["/tmp/t.md"], "", { dryRun: true }).args).toEqual(["--file", "/tmp/t.md", "--dry-run"]);
    const wf = readFileSync(".github/workflows/on-demand.yml", "utf8");
    expect(wf).toMatch(/options: \[materials, render, rescore, govt, gemini\]/);
    expect(wf).toMatch(/gemini\)[\s\S]*npm run import:gemini -- --file "\$RUNNER_TEMP\/gemini\.md"/);
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["import:gemini"]).toBe("tsx src/scripts/import-gemini.ts");
    expect(wf).toMatch(/materials\) npm run materials -- --ids "\$IDS" --instructions/);
    expect(wf).toMatch(/rescore\)\s+npm run score -- --ids/);
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts.score).toBe("tsx src/scripts/daily.ts --no-discover");
  });
});
