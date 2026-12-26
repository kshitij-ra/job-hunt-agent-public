/**
 * One pipeline run at a time on this machine. GitHub Actions has its own
 * concurrency group; on a PC, the scheduled daily run, a dashboard button and
 * a command you typed could otherwise overlap and do the same LLM work twice.
 * A later run waits for the earlier one. A lock whose process is gone (a
 * crash, a reboot) is taken over.
 */
import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { join } from "node:path";
import { sleep } from "./http";
import { closeBrowser } from "./materials/browser";
import { CACHE_DIR } from "./paths";

const LOCK = join(CACHE_DIR, "pipeline.lock");

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e.code === "EPERM"; // exists, owned by someone else
  }
}

function tryLock(name: string): boolean {
  try {
    const fd = openSync(LOCK, "wx");
    writeSync(fd, JSON.stringify({ pid: process.pid, name, started: new Date().toISOString() }));
    closeSync(fd);
    return true;
  } catch (e: any) {
    if (e.code !== "EEXIST") throw e;
    return false;
  }
}

function holder(): { pid: number; name: string; started: string } | null {
  try {
    return JSON.parse(readFileSync(LOCK, "utf8"));
  } catch {
    return null; // being written or removed right now
  }
}

export async function withPipelineLock<T>(name: string, fn: () => Promise<T>, o: { waitMs?: number; pollMs?: number } = {}): Promise<T> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const deadline = Date.now() + (o.waitMs ?? 90 * 60_000);
  let told = false;
  while (!tryLock(name)) {
    const h = holder();
    if (h && !alive(h.pid)) {
      console.log(`Taking over a stale lock from ${h.name} (process ${h.pid} is gone).`);
      try {
        unlinkSync(LOCK);
      } catch {
        // another waiter removed it first
      }
      continue;
    }
    if (Date.now() > deadline) throw new Error(`Another run (${h?.name ?? "unknown"}, process ${h?.pid ?? "?"}) is still going; try again later or delete ${LOCK}.`);
    if (!told && h) console.log(`Waiting for ${h.name} (process ${h.pid}, started ${h.started}) to finish…`);
    told = true;
    await sleep(o.pollMs ?? 10_000);
  }
  const release = () => {
    try {
      if (holder()?.pid === process.pid) unlinkSync(LOCK);
    } catch {
      // already gone
    }
  };
  process.once("exit", release); // process.exit() inside fn skips finally
  try {
    return await fn();
  } finally {
    // A resume browser left open would keep the process alive after the run.
    await closeBrowser();
    release();
    process.removeListener("exit", release);
  }
}
