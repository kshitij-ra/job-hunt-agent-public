/**
 * Polite HTTP helpers for public job-board APIs: timeouts, one retry on
 * transient errors, and a small concurrency limit so we never hammer a
 * board (unpaced pagination got another project IP-banned).
 */

const UA = "job-hunt-agent/0.1 (personal job search; +https://github.com/kshitij-ra/job-hunt-agent-public)";

export class HttpError extends Error {
  constructor(readonly status: number, readonly url: string) {
    super(`HTTP ${status} for ${url}`);
  }
}

/** A browser User-Agent for the few sites that refuse honest bots; opt in per request. */
export const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

/**
 * The site refused us (403/406/429, or a CAPTCHA/challenge page). The source
 * treats this as "blocked for today": logged, never retried (CONTRIBUTING.md rule 5).
 */
export class BlockedError extends HttpError {
  constructor(status: number, url: string, readonly reason: string) {
    super(status, url);
    this.message = `blocked (${reason}) for ${url}`;
  }
}

// Markers of bot-challenge pages (Cloudflare, PerimeterX, DataDome, generic).
// Checked only on HTML, so a JSON job list that mentions "captcha" isn't a block.
const CHALLENGE_MARKERS = /cf-chl|challenge-platform|cf_chl_opt|px-captcha|captcha-delivery\.com|datadome|verify you are human|are you a robot|unusual traffic from your/i;
const CHALLENGE_TITLE = /<title>[^<]*(just a moment|attention required|access denied|security check|captcha|are you a robot)[^<]*<\/title>/i;

/** Why a response looks like a block, or undefined if it doesn't. Pure. */
export function blockReason(status: number, body = "", contentType = ""): string | undefined {
  if ([403, 406, 429].includes(status)) return `HTTP ${status}`;
  const head = body.slice(0, 20_000);
  const html = /html/i.test(contentType) || /^\s*</.test(head);
  if (!html || /^\s*<\?xml|^\s*<rss|^\s*<feed/i.test(head)) return undefined;
  if (CHALLENGE_TITLE.test(head) || CHALLENGE_MARKERS.test(head)) return "challenge/CAPTCHA page";
  return undefined;
}

export interface FetchOpts {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  /** Sent as-is if a string, else as JSON. */
  body?: unknown;
  /** Send BROWSER_UA instead of the project's User-Agent. */
  browserUA?: boolean;
  /** Throw BlockedError on 403/406/429 or a challenge page, without retrying. */
  detectBlocks?: boolean;
  /** Aborts the request (e.g. a source's time budget). Never retried once aborted. */
  signal?: AbortSignal;
  /** Called once per request actually sent, retries included (for quotas). */
  onRequest?: () => void;
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  const { timeoutMs = 25_000, retries = 1 } = opts;
  const json = opts.body !== undefined && typeof opts.body !== "string";
  for (let attempt = 0; ; attempt++) {
    try {
      opts.signal?.throwIfAborted();
      opts.onRequest?.();
      const timeout = AbortSignal.timeout(timeoutMs);
      const res = await fetch(url, {
        method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
        headers: {
          "user-agent": opts.browserUA ? BROWSER_UA : UA,
          accept: "application/json, text/html;q=0.9",
          ...(json ? { "content-type": "application/json" } : {}),
          ...opts.headers,
        },
        body: opts.body === undefined ? undefined : json ? JSON.stringify(opts.body) : (opts.body as string),
        signal: opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout,
        redirect: "follow",
      });
      if (!res.ok) {
        if (opts.detectBlocks) {
          const reason = blockReason(res.status);
          if (reason) throw new BlockedError(res.status, url, reason);
        }
        // Retry only server errors and rate limits; 404 means "no such board".
        if ((res.status >= 500 || res.status === 429) && attempt < retries) {
          await sleep(1500 * (attempt + 1));
          continue;
        }
        throw new HttpError(res.status, url);
      }
      const text = await res.text();
      if (opts.detectBlocks) {
        const reason = blockReason(res.status, text, res.headers.get("content-type") ?? "");
        if (reason) throw new BlockedError(res.status, url, reason);
      }
      return text;
    } catch (e) {
      if (e instanceof HttpError || attempt >= retries || opts.signal?.aborted) throw e;
      await sleep(1500 * (attempt + 1));
    }
  }
}

/** Downloads a binary file (e.g. a PDF notice). Rejects anything larger than maxBytes. */
export async function fetchBuffer(url: string, opts: { timeoutMs?: number; retries?: number; maxBytes?: number; browserUA?: boolean } = {}): Promise<{ data: Buffer; contentType: string; url: string }> {
  const { timeoutMs = 30_000, retries = 1, maxBytes = 15_000_000 } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": opts.browserUA ? BROWSER_UA : UA, accept: "application/pdf, text/html;q=0.9, */*;q=0.5" }, signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
      if (!res.ok) {
        if ((res.status >= 500 || res.status === 429) && attempt < retries) {
          await sleep(1500 * (attempt + 1));
          continue;
        }
        throw new HttpError(res.status, url);
      }
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > maxBytes) throw new Error(`${url}: ${len} bytes is over the ${maxBytes}-byte limit`);
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > maxBytes) throw new Error(`${url}: ${data.length} bytes is over the ${maxBytes}-byte limit`);
      return { data, contentType: res.headers.get("content-type") ?? "", url: res.url || url };
    } catch (e) {
      if (e instanceof HttpError || attempt >= retries) throw e;
      await sleep(1500 * (attempt + 1));
    }
  }
}

export async function fetchJson<T>(url: string, opts?: FetchOpts): Promise<T> {
  return JSON.parse(await fetchText(url, opts)) as T;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs `fn` over items with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
