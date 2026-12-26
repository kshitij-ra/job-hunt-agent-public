/**
 * Environment variables, loaded from .env when present (local runs) and from
 * the real environment otherwise (GitHub Actions, Vercel).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./paths";

let loaded = false;

/** Loads .env once. Node 22's built-in loader; real env vars win over the file. */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const file = join(REPO_ROOT, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
}

export function env(name: string): string | undefined {
  loadEnv();
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export function requireEnv(name: string, hint = ""): string {
  const v = env(name);
  if (!v) throw new Error(`Missing environment variable ${name}.${hint ? " " + hint : ""} See .env.example.`);
  return v;
}

/** Accepts raw JSON or base64-encoded JSON (easier to paste into CI secrets). */
export function jsonEnv<T>(name: string): T {
  const raw = requireEnv(name);
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${name} is neither JSON nor base64-encoded JSON.`);
  }
}
