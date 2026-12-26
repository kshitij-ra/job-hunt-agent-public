/**
 * Provider-agnostic LLM access. Switch with one env var:
 *   LLM_PROVIDER=claude-code (default; your Claude subscription through the
 *                             Claude Code CLI, no API key; CLAUDE_CODE_MODEL)
 *   LLM_PROVIDER=gemini      (GEMINI_API_KEY, GEMINI_MODELS)
 *   LLM_PROVIDER=anthropic   (a paid ANTHROPIC_API_KEY, ANTHROPIC_MODEL)
 *
 * Everything goes through generateJSON(): the model must return JSON matching
 * a zod schema (enforced by each provider's structured-output mode and then
 * validated again here). Lessons applied from other projects:
 *  - model names come from env vars with a fallback list (models get retired)
 *  - a generous output budget, because Gemini "thinking" tokens count against
 *    it and a small cap silently produced empty output / score 0 elsewhere
 *  - pacing + backoff for free-tier rate limits
 */
import Anthropic from "@anthropic-ai/sdk";
import { ApiError, GoogleGenAI } from "@google/genai";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { env, requireEnv } from "./env";
import { sleep } from "./http";

export interface GenerateOptions<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Used for logs and error messages. */
  label?: string;
  maxOutputTokens?: number;
  /** A PDF the model reads alongside the prompt (e.g. a scanned notice with no text layer). */
  pdf?: Buffer;
  /**
   * Let the model search and read the web. Only for the CTC lookup:
   * its prompt carries company + title + city, never a JD, and its answer is
   * validated by code. Claude Code gets WebSearch/WebFetch, Gemini Google
   * Search grounding, the Anthropic API its web search tool.
   */
  web?: boolean;
  /**
   * Claude Code model for this call (e.g. "haiku" for scoring). Other
   * providers ignore it. Unset: CLAUDE_CODE_MODEL.
   */
  model?: string;
  /** Claude Code effort for this call. Other providers ignore it. Unset: CLAUDE_CODE_EFFORT. */
  effort?: string;
}

export interface LLM {
  provider: "claude-code" | "gemini" | "anthropic";
  generateJSON<T>(opts: GenerateOptions<T>): Promise<{ data: T; model: string }>;
}

/**
 * The LLM can't be used for the rest of this run (usage limit reached, not
 * logged in, CLI missing). Loops stop at the first one and leave the remaining
 * work for the next run instead of logging the same error for every job.
 */
export class LlmUnavailableError extends Error {
  name = "LlmUnavailableError";
}
export const isLlmUnavailable = (e: unknown): e is LlmUnavailableError => e instanceof LlmUnavailableError;

/** JSON Schema for the providers: zod's output minus the $schema marker. */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** Parses model text as JSON (tolerating ```json fences) and validates it. */
export function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  return schema.parse(JSON.parse(cleaned));
}

// Minimum gap between calls; free Gemini tiers allow roughly 10-15 requests/minute.
const MIN_INTERVAL_MS = Number(env("LLM_MIN_INTERVAL_MS") ?? 6500);
let lastCall = 0;
async function pace() {
  const wait = lastCall + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
}

// ---------------------------------------------------------------- Gemini
class GeminiLLM implements LLM {
  provider = "gemini" as const;
  private ai = new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY", "Get one at https://aistudio.google.com/apikey") });
  private models = (env("GEMINI_MODELS") ?? "gemini-flash-latest,gemini-flash-lite-latest").split(",").map((m) => m.trim()).filter(Boolean);

  async generateJSON<T>(o: GenerateOptions<T>) {
    const errors: string[] = [];
    for (const model of this.models) {
      // Up to 3 attempts per model: rate limits back off, bad JSON is retried once.
      for (let attempt = 0; attempt < 3; attempt++) {
        await pace();
        try {
          const res = await this.ai.models.generateContent({
            model,
            contents: o.pdf ? [{ role: "user", parts: [{ inlineData: { mimeType: "application/pdf", data: o.pdf.toString("base64") } }, { text: o.prompt }] }] : o.prompt,
            config: {
              systemInstruction: o.system,
              responseMimeType: "application/json",
              responseJsonSchema: jsonSchemaFor(o.schema),
              maxOutputTokens: o.maxOutputTokens ?? 16384,
              temperature: 0.2,
              ...(o.web ? { tools: [{ googleSearch: {} }] } : {}),
            },
          });
          const finish = res.candidates?.[0]?.finishReason;
          const text = res.text ?? "";
          if (!text) throw new Error(`empty response (finishReason=${finish ?? "unknown"})`);
          return { data: parseJson(text, o.schema), model };
        } catch (e: any) {
          const status = e instanceof ApiError ? e.status : undefined;
          errors.push(`${model}: ${status ? `HTTP ${status} ` : ""}${String(e.message).slice(0, 200)}`);
          if (status === 429) {
            await sleep(20_000 * (attempt + 1));
            continue;
          }
          if (status === 404 || status === 400 || status === 403) break; // try the next model
          if (status && status >= 500) {
            await sleep(5000);
            continue;
          }
          if (attempt >= 1) break; // invalid JSON twice: next model
        }
      }
    }
    throw new Error(`LLM failed for ${o.label ?? "request"}:\n  ${errors.join("\n  ")}`);
  }
}

// ---------------------------------------------------------------- Anthropic
class AnthropicLLM implements LLM {
  provider = "anthropic" as const;
  private client = new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY", "A paid key from console.anthropic.com.") });
  private model = env("ANTHROPIC_MODEL") ?? "claude-opus-5-5";

  async generateJSON<T>(o: GenerateOptions<T>) {
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      await pace();
      try {
        // Server-side fallback reroutes a safety-classifier refusal to another
        // model automatically; harmless for normal requests.
        const res = await this.client.beta.messages.create({
          model: this.model,
          max_tokens: o.maxOutputTokens ?? 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: o.system,
          messages: [
            {
              role: "user",
              content: o.pdf
                ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: o.pdf.toString("base64") } }, { type: "text", text: o.prompt }]
                : o.prompt,
            },
          ],
          output_config: { effort: "medium", format: { type: "json_schema", schema: jsonSchemaFor(o.schema) } },
          ...(o.web ? { tools: [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 5 }] } : {}),
        });
        if (res.stop_reason === "refusal") throw new Error("model refused the request");
        if (res.stop_reason === "max_tokens") throw new Error("output hit max_tokens");
        if (res.stop_reason === "pause_turn") throw new Error("web search didn't finish in one turn");
        const texts = res.content.flatMap((b) => (b.type === "text" ? [b.text] : []));
        // With web search, text before a search ("Let me look...") is its own block; the answer is the last one.
        const text = o.web ? (texts.at(-1) ?? "") : texts.join("");
        return { data: parseJson(text, o.schema), model: res.model };
      } catch (e: any) {
        lastError = String(e.message).slice(0, 300);
        if (e instanceof Anthropic.RateLimitError) {
          await sleep(20_000);
          continue;
        }
        if (e instanceof Anthropic.APIError && e.status && e.status < 500) break;
      }
    }
    throw new Error(`LLM failed for ${o.label ?? "request"}: ${lastError}`);
  }
}

// ---------------------------------------------------------------- Claude Code
/**
 * Runs the Claude Code CLI in print mode (`claude -p`), which uses whoever is
 * logged in to Claude Code on this machine: a Pro or Max subscription, no API
 * key and no extra cost (calls count against the plan's usage limits). In
 * GitHub Actions, CLAUDE_CODE_OAUTH_TOKEN (from `claude setup-token`) logs in.
 *
 * Each call is one fresh, isolated session:
 *  - our own system prompt replaces Claude Code's (fewer tokens, no coding persona);
 *  - no tools, except Read when there's a PDF to look at (and WebSearch +
 *    WebFetch for the CTC lookup only, via claudeCodeWebArgs);
 *  - --safe-mode skips your CLAUDE.md, hooks, plugins and MCP servers;
 *  - an empty temp dir as the working directory;
 *  - no saved transcript.
 * --json-schema makes the CLI validate the answer; we validate it again with zod.
 */
export const USAGE_LIMIT_RE = /usage limit|hit your (usage )?limit|limit reached|limit will reset|resets? at|out of (extra )?usage|rate.?limit|\b429\b/i;
export const NOT_LOGGED_IN_RE = /not logged in|please run \/login|\/login\b|invalid (api key|bearer token)|authentication_error|oauth token (has )?(expired|revoked)|\b401\b/i;

export interface ClaudeCodeResult {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: unknown;
  api_error_status?: number | null;
  modelUsage?: Record<string, { outputTokens?: number }>;
}

/**
 * The model that wrote the answer: the one with the most output tokens. The CLI
 * also lists a small internal Haiku step, often first. Exported for tests.
 */
export function mainModel(usage: ClaudeCodeResult["modelUsage"]): string | undefined {
  return Object.entries(usage ?? {}).sort((a, b) => (b[1].outputTokens ?? 0) - (a[1].outputTokens ?? 0))[0]?.[0];
}

/** The command line for one call. Exported for tests. */
export function claudeCodeArgs(o: { models: string[]; effort?: string; systemFile: string; schema: Record<string, unknown>; withPdf: boolean }): string[] {
  const [model, ...fallbacks] = o.models;
  return [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(o.schema),
    "--system-prompt-file", o.systemFile,
    "--model", model,
    ...(fallbacks.length ? ["--fallback-model", fallbacks.join(",")] : []),
    ...(o.effort ? ["--effort", o.effort] : []),
    "--tools", o.withPdf ? "Read" : "",
    ...(o.withPdf ? ["--allowedTools", "Read"] : []),
    "--permission-prompts", "none",
    "--safe-mode",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
}

/** The web tools the CTC lookup may use. Nothing else: no Bash, no file access. */
export const CLAUDE_WEB_TOOLS = ["WebSearch", "WebFetch"] as const;

/**
 * The command line for a call that may use the web (the CTC lookup
 * only). The same isolation as claudeCodeArgs (safe mode, no MCP, no saved
 * session, our own system prompt) but with WebSearch and WebFetch as the only
 * tools, and a turn cap so a wandering search can't run up usage. Kept
 * separate so the default call can never gain tools by accident. Exported for tests.
 */
export function claudeCodeWebArgs(o: { models: string[]; effort?: string; systemFile: string; schema: Record<string, unknown>; maxTurns?: number }): string[] {
  const [model, ...fallbacks] = o.models;
  const tools = CLAUDE_WEB_TOOLS.join(",");
  return [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(o.schema),
    "--system-prompt-file", o.systemFile,
    "--model", model,
    ...(fallbacks.length ? ["--fallback-model", fallbacks.join(",")] : []),
    ...(o.effort ? ["--effort", o.effort] : []),
    "--tools", tools,
    "--allowedTools", tools,
    "--max-turns", String(o.maxTurns ?? 15),
    "--permission-prompts", "none",
    "--safe-mode",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
}

/** Turns the CLI's JSON result into data, or the right kind of error. Exported for tests. */
export function readClaudeCodeResult<T>(out: ClaudeCodeResult, schema: z.ZodType<T>): T {
  if (out.is_error || (out.subtype && out.subtype !== "success")) {
    const msg = String(out.result || out.subtype || "unknown error").slice(0, 300);
    if (out.api_error_status === 429 || USAGE_LIMIT_RE.test(msg)) {
      throw new LlmUnavailableError(`Claude usage limit reached (${msg}). Unfinished work waits for the next run.`);
    }
    if (out.api_error_status === 401 || NOT_LOGGED_IN_RE.test(msg)) {
      throw new LlmUnavailableError(`Claude Code isn't logged in (${msg}). Run \`claude\` and log in with your subscription, or set CLAUDE_CODE_OAUTH_TOKEN.`);
    }
    throw new Error(`Claude Code: ${msg}`);
  }
  if (out.structured_output !== undefined && out.structured_output !== null) return schema.parse(out.structured_output);
  return parseJson(out.result ?? "", schema);
}

class ClaudeCodeLLM implements LLM {
  provider = "claude-code" as const;
  private bin = env("CLAUDE_BIN") ?? "claude";
  private models = (env("CLAUDE_CODE_MODEL") ?? "sonnet").split(",").map((m) => m.trim()).filter(Boolean);
  private effort = env("CLAUDE_CODE_EFFORT") ?? "medium";
  private timeoutMs = Number(env("CLAUDE_CODE_TIMEOUT_MS") ?? 600_000);
  /** Set once the CLI can't be used (usage limit, login); later calls fail fast. */
  private unavailable: string | null = null;

  async generateJSON<T>(o: GenerateOptions<T>) {
    if (this.unavailable) throw new LlmUnavailableError(this.unavailable);
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await this.run(o);
        const model = mainModel(out.modelUsage) ?? (o.model || this.models[0]);
        return { data: readClaudeCodeResult(out, o.schema), model };
      } catch (e: any) {
        if (isLlmUnavailable(e)) {
          this.unavailable = e.message;
          throw e;
        }
        lastError = String(e.message).slice(0, 300); // bad JSON or a transient error: one retry
      }
    }
    throw new Error(`LLM failed for ${o.label ?? "request"}: ${lastError}`);
  }

  private run(o: GenerateOptions<unknown>): Promise<ClaudeCodeResult> {
    if (o.web && o.pdf) return Promise.reject(new Error("a web call can't also read a PDF"));
    // Files, not arguments: Windows limits a command line to 32 KB.
    const dir = mkdtempSync(join(tmpdir(), "job-hunt-claude-"));
    const systemFile = join(dir, "system.md");
    writeFileSync(systemFile, o.system);
    let prompt = o.prompt;
    if (o.pdf) {
      writeFileSync(join(dir, "document.pdf"), o.pdf);
      prompt = "The document is the PDF file ./document.pdf in the current directory. Read all of it with the Read tool first.\n\n" + prompt;
    }
    const args = o.web
      ? claudeCodeWebArgs({ models: o.model ? [o.model] : this.models, effort: o.effort ?? this.effort, systemFile, schema: jsonSchemaFor(o.schema) })
      : claudeCodeArgs({ models: o.model ? [o.model] : this.models, effort: o.effort ?? this.effort, systemFile, schema: jsonSchemaFor(o.schema), withPdf: Boolean(o.pdf) });
    // A JS file (the e2e fake) runs with this Node; anything else is an executable.
    const [cmd, argv]: [string, string[]] = /\.[cm]?js$/.test(this.bin) ? [process.execPath, [this.bin, ...args]] : [this.bin, args];
    // Never pass an API key: the CLI would bill it instead of using the
    // subscription. Blank CLAUDE_*/ANTHROPIC_* lines copied from .env.example
    // (e.g. CLAUDE_CODE_OAUTH_TOKEN=) would count as set, so drop those too.
    const childEnv = Object.fromEntries(
      Object.entries(process.env).filter(([k, v]) => k !== "ANTHROPIC_API_KEY" && !(/^(CLAUDE|ANTHROPIC)_/.test(k) && !v?.trim())),
    ) as NodeJS.ProcessEnv;

    return new Promise<ClaudeCodeResult>((resolve, reject) => {
      const child = spawn(cmd, argv, { cwd: dir, env: childEnv, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => child.kill(), this.timeoutMs);
      const done = (fn: () => void) => {
        clearTimeout(timer);
        rmSync(dir, { recursive: true, force: true });
        fn();
      };
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", (e: NodeJS.ErrnoException) =>
        done(() =>
          reject(
            e.code === "ENOENT"
              ? new LlmUnavailableError(`Claude Code CLI not found ("${this.bin}"). Install it (https://code.claude.com/docs/en/setup), run \`claude\` once to log in, or set CLAUDE_BIN to its full path.`)
              : e,
          ),
        ),
      );
      child.on("close", (code, signal) =>
        done(() => {
          const text = stdout.trim();
          if (signal) return reject(new Error(`Claude Code timed out after ${Math.round(this.timeoutMs / 1000)} s`));
          try {
            resolve(JSON.parse(text.slice(text.indexOf("{"))) as ClaudeCodeResult);
          } catch {
            const msg = (stderr || stdout).trim().slice(0, 300) || `exit code ${code}`;
            if (USAGE_LIMIT_RE.test(msg)) return reject(new LlmUnavailableError(`Claude usage limit reached (${msg}). Unfinished work waits for the next run.`));
            if (NOT_LOGGED_IN_RE.test(msg)) return reject(new LlmUnavailableError(`Claude Code isn't logged in (${msg}). Run \`claude\` and log in, or set CLAUDE_CODE_OAUTH_TOKEN.`));
            reject(new Error(`Claude Code: ${msg}`));
          }
        }),
      );
      child.stdin.end(prompt);
    });
  }
}

let instance: LLM | null = null;
export function getLLM(): LLM {
  if (instance) return instance;
  const provider = (env("LLM_PROVIDER") ?? "claude-code").toLowerCase();
  if (provider === "claude-code") instance = new ClaudeCodeLLM();
  else if (provider === "gemini") instance = new GeminiLLM();
  else if (provider === "anthropic") instance = new AnthropicLLM();
  else throw new Error(`LLM_PROVIDER must be "claude-code", "gemini" or "anthropic", got "${provider}"`);
  return instance;
}
