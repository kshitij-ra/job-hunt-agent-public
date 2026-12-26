// End-to-end smoke-test preload: fakes Google OAuth, Sheets, Drive and the
// Gemini API with in-memory state persisted to $MOCK_STATE (a JSON file), so
// the real scripts and the real dashboard run with no accounts at all.
// Real job-board APIs (Greenhouse, Lever, Ashby, careers pages) pass through.
//
// Load it with:  NODE_OPTIONS="--import ./test/e2e/mock-google.mjs"
// test/e2e/run.mjs sets everything up; see test/e2e/README.md.
//
// MOCK_WINDOW=0 is for Next.js: instead of a global `window` (which breaks
// React rendering), it patches gaxios' fetch adapter, which the Google SDKs use.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const STATE = process.env.MOCK_STATE;
if (!STATE) throw new Error("mock-google.mjs: set MOCK_STATE to a JSON file path");
const load = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { sheets: { Sheet1: { sheetId: 0, values: [] } }, nextId: 1, calls: {} });
const save = (s) => writeFileSync(STATE, JSON.stringify(s));
const count = (st, key) => (st.calls[key] = (st.calls[key] ?? 0) + 1);
const realFetch = globalThis.fetch.bind(globalThis);
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

function parseRange(r) {
  const m = decodeURIComponent(r).match(/^'?([^'!]+)'?(?:!([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?)?$/);
  if (!m) throw new Error("bad range " + r);
  const col = (s) => (s ? [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : 0);
  return { tab: m[1], col: col(m[2]), row: m[3] ? Number(m[3]) - 1 : 0, raw: m };
}

// ------------------------------------------------------------ fake LLM output
// The fake tailored resume is built from YOUR experience bank, using each
// entry's first bullet verbatim, so it passes the truth check with any profile.
function fakeTailored() {
  const root = process.env.REPO_ROOT ?? process.cwd();
  const bank = readFileSync(join(root, "profile", "experience-bank.md"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const sections = [];
  let section = null;
  let entry = null;
  for (const line of bank.split("\n")) {
    const h2 = line.match(/^##\s+([\w-]+)\s*\|/);
    const h3 = line.match(/^###\s+([\w.-]+)\s*\|/);
    if (h2) sections.push((section = { id: h2[1], entries: [] }));
    else if (h3 && section) section.entries.push((entry = { id: h3[1], bullets: [], skills: [] }));
    else if (entry && /^\s*-\s*skills\s*:/.test(line)) entry.skills = line.split(":")[1].split(",").map((s) => s.trim()).filter(Boolean);
    else if (entry && /^\s{2,}-\s+\S/.test(line)) entry.bullets.push(line.replace(/^\s*-\s+/, "").trim());
  }
  const bullets = (e) => e.bullets.slice(0, 1).map((text) => ({ text, source_ids: [e.id] }));
  const employers = sections.filter((s) => !["projects", "learned"].includes(s.id));
  const projects = sections.find((s) => s.id === "projects")?.entries ?? [];
  const skills = [...new Set(sections.flatMap((s) => s.entries.flatMap((e) => e.skills)))].slice(0, 12);
  const facts = readFileSync(join(root, "profile", "facts.yaml"), "utf8");
  return {
    jd_keywords: skills.slice(0, 6),
    headline: facts.match(/^\s+title:\s*(.+)$/m)?.[1].trim() ?? "Software Engineer",
    summary: "Engineer who builds and ships backend services.",
    experience: employers.map((s) => ({ employer_id: s.id, bullets: s.entries.slice(0, 3).flatMap(bullets) })).filter((e) => e.bullets.length),
    projects: projects.slice(0, 2).map((e) => ({ entry_id: e.id, bullets: bullets(e) })).filter((p) => p.bullets.length),
    skills: [{ category: "Skills", items: skills }],
    stretch_notes: [],
  };
}

// Fake government notice. Quotes are copied from the real notice text in the
// prompt so the quote check passes; the criteria themselves are made up and
// sized to fit the sample profile (born 2003, B.Tech CSE, GATE 2025 CS).
let noticeN = 0;
function fakeNotice(user) {
  noticeN++;
  const text = (JSON.parse(user)?.[0]?.parts?.at(-1)?.text ?? JSON.parse(user)) + "";
  const body = String(text).split("<notice>")[1] ?? "";
  const words = body.replace(/\\n|\s+/g, " ").trim().split(" ").filter(Boolean);
  const q = (i) => words.slice(i * 6, i * 6 + 6).join(" ");
  const end = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  return {
    organization: "Fake Electronics Ltd", advt_no: `FAKE/${noticeN}/2026`, level: "psu", state: "", role_category: "it_software",
    posts: [{
      post_name: "Probationary Engineer (Computer Science)", vacancies: 12, pay: "Level 7",
      education: { text: "B.E./B.Tech in Computer Science", quote: q(0), degrees: ["B.E.", "B.Tech"], disciplines: ["Computer Science"], min_percentage: noticeN % 2 ? null : 60 },
      age: { min: 21, max: noticeN % 3 === 0 ? 20 : 28, cutoff_date: "2026-10-01", quote: q(1) },
      relaxations: [{ category: "OBC-NCL", years: 3, quote: q(2) }],
      experience: { months: null, text: "", quote: "" },
      exam: { name: "", papers: [], years: [], quote: "" },
      domicile_state: "", language: "", other_conditions: [],
    }],
    dates: { application_start: new Date().toISOString().slice(0, 10), application_end: end, fee_last_date: end, exam_date: "" },
    fees: [{ category: "General/OBC/EWS", amount_inr: 472 }, { category: "SC/ST/PwBD", amount_inr: 0 }],
    application_mode: "online", apply_url: "", documents_required: ["Recent photograph", "Signature", "B.Tech degree certificate", "Class 10 certificate (date of birth proof)"],
    photo_signature_specs: "Photo 20-50 KB JPG; signature 10-20 KB",
    selection_process: "Written test and interview", how_to_apply: ["Register on the portal", "Fill the form", "Upload documents", "Pay the fee", "Submit and print"],
    relevance: 80, relevance_reason: "fake",
  };
}

let scoreN = 0;
function fakeScore() {
  // Cycles through outcomes so one run exercises every status rule:
  // shortlisted (88), prep_first (72 + quick-learn gap), new (55), excluded (not eligible).
  scoreN++;
  const s = [88, 72, 55, 40][scoreN % 4];
  return {
    requirements: [
      { requirement: "Go", importance: "critical", evidence_tier: "stated", jd_quote: "must know Go", match: scoreN % 4 === 1 ? "missing" : "met", evidence: "Example Co", gap_type: scoreN % 4 === 1 ? "quick_learn" : "none", skill: "go" },
      { requirement: "Kafka", importance: "high", evidence_tier: "inferred", jd_quote: "", match: "missing", evidence: "", gap_type: "medium", skill: "kafka" },
    ],
    eligibility: { verdict: scoreN % 4 === 3 ? "no" : "yes", reason: scoreN % 4 === 3 ? "requires US work authorization" : "" },
    dimensions: { skills: { score: s, note: "" }, experience: { score: s, note: "" }, role_fit: { score: s, note: "" }, location_comp: { score: 70, note: "" }, growth: { score: 70, note: "" } },
    confidence: "medium", red_flags: [], salary_location_fit: "fake", why_apply: "Fake score for the smoke test", reasons: "Fake score for the smoke test.",
  };
}

function fakeGemini(body) {
  if (!body.generationConfig?.responseJsonSchema) throw new Error("no JSON schema sent to Gemini");
  const out = fakeLLM(JSON.stringify(body.systemInstruction ?? ""), JSON.stringify(body.contents ?? ""));
  // Google Search grounding for the CTC lookup only.
  const search = JSON.stringify(body.tools ?? []).includes("googleSearch");
  if (search !== (out[0] === "ctc")) throw new Error(`Google Search ${search ? "given to" : "missing from"} a ${out[0]} call`);
  return out;
}

/**
 * For test/e2e/fake-claude.mjs, which runs as a new process per call: the
 * counters that vary the fake answers come from the saved call counts.
 */
export function fakeClaude(system, prompt) {
  const st = load();
  scoreN = st.calls["claude score"] ?? 0;
  noticeN = st.calls["claude govt"] ?? 0;
  const [kind, data] = fakeLLM(JSON.stringify(system), JSON.stringify(prompt));
  count(st, `claude ${kind}`);
  save(st);
  return [kind, data];
}

// Recognises each prompt by a phrase from its system instruction.
function fakeLLM(sys, user) {
  if (user.includes('{\\"ok\\": true}') || user.includes('{"ok": true}')) return ["doctor", { ok: true }];
  if (/expert resume writer|fixing a tailored/.test(sys)) return ["resume", fakeTailored()];
  if (/two reviewers/.test(sys)) return ["review", { edits: [], issues: [] }];
  if (/cover letters/.test(sys)) return ["cover", { subject: "Application", body: "Dear Hiring Team,\n\nThis is a fake cover letter from the smoke test.\n\nRegards" }];
  if (/recruiter screening/.test(sys)) return ["screening", { questions: [{ question: "Notice period?", answer: "see answers bank", source: "answers_bank" }, { question: "Do you have a passport?", answer: "NEEDS YOU: passport status", source: "needs_you" }] }];
  if (/government recruitment notifications/.test(sys)) return ["govt", fakeNotice(user)];
  if (/salary researcher/.test(sys))
    return ["ctc", { found: true, min_lpa: 14, max_lpa: 22, confidence: "medium", sources: [{ url: "https://www.ambitionbox.com/salaries/example-salaries", what: "fake: Software Engineer, 14-22 LPA" }], note: "Fake estimate from the smoke test." }];
  if (/learning plans/.test(sys))
    return ["learning", { skill: "go", why_it_matters: "x", builds_on: "x", estimated_time: "2 days", steps: [{ step: "Tour", detail: "go.dev/tour" }], resources: [{ title: "Tour of Go", url: "https://go.dev/tour/", kind: "tutorial", free: true }, { title: "Dead link", url: "https://example.invalid/nope", kind: "docs", free: true }], mini_project: { title: "CLI", description: "d", acceptance_criteria: ["works"], how_to_show_it: "README" }, interview_questions: [{ question: "Goroutines?", hint: "lightweight threads" }] }];
  return ["score", fakeScore()];
}

// ------------------------------------------------------------ fake Sheets
function sheets(st, u, method, body) {
  count(st, `sheets ${method} ${u.pathname.replace(/\/values\/.*/, "/values/*").replace(/spreadsheets\/[^/:]+/, "spreadsheets/:id")}`);
  const p = u.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, "");
  if (p === "" && method === "GET")
    return { sheets: Object.entries(st.sheets).map(([title, s]) => ({ properties: { title, sheetId: s.sheetId, gridProperties: { columnCount: Math.max(26, ...s.values.map((r) => r.length)) } }, conditionalFormats: [] })) };
  if (p === ":batchUpdate") {
    for (const r of body.requests ?? []) {
      if (r.addSheet) st.sheets[r.addSheet.properties.title] = { sheetId: st.nextId++, values: [] };
      if (r.deleteSheet) for (const [t, s] of Object.entries(st.sheets)) if (s.sheetId === r.deleteSheet.sheetId) delete st.sheets[t];
      if (r.deleteDimension) for (const s of Object.values(st.sheets)) if (s.sheetId === r.deleteDimension.range.sheetId) s.values.splice(r.deleteDimension.range.startIndex, r.deleteDimension.range.endIndex - r.deleteDimension.range.startIndex);
    }
    return { replies: [] };
  }
  if (p === "/values:batchUpdate") {
    for (const d of body.data) write(st, d.range, d.values);
    return {};
  }
  if (p.startsWith("/values/")) {
    const [range, action] = p.slice("/values/".length).split(":");
    const { tab, row, raw } = parseRange(range);
    const sh = st.sheets[tab];
    if (!sh) return json({ error: { code: 400, message: "Unable to parse range: " + tab } }, 400);
    if (action === "append") return sh.values.push(...body.values), {};
    if (action === "clear") return (sh.values = sh.values.slice(0, 1)), {};
    if (method === "PUT") return write(st, range, body.values), {};
    const single = raw[3] && raw[5] !== undefined && raw[4] === "";
    const v = single ? sh.values.slice(row, row + 1) : sh.values;
    // Like the real API with FORMATTED_VALUE (src/lib/sheets.ts), every cell comes back as text.
    return { values: v.length ? v.map((r) => Array.from(r, (c) => String(c ?? ""))) : undefined };
  }
  throw new Error(`unhandled sheets call ${method} ${p}`);
}

function write(st, range, values) {
  const { tab, row, col } = parseRange(range);
  const sh = st.sheets[tab];
  values.forEach((r, i) => {
    sh.values[row + i] ??= [];
    r.forEach((v, j) => (sh.values[row + i][col + j] = v));
  });
}

// ------------------------------------------------------------ fake Drive
async function drive(st, u, method, init) {
  st.drive ??= { files: {}, n: 1 };
  count(st, `drive ${method} ${u.pathname.replace(/files\/[^/]+/, "files/:id")}`);
  const link = (id) => `https://drive.fake/${id}`;
  const idMatch = u.pathname.match(/files\/([^/]+)$/);
  if (method === "GET" && !idMatch) {
    const q = u.searchParams.get("q") ?? "";
    const name = q.match(/name = '((?:[^'\\]|\\.)*)'/)?.[1]?.replace(/\\'/g, "'");
    const parent = q.match(/'([^']+)' in parents/)?.[1];
    const mime = q.match(/mimeType = '([^']+)'/)?.[1];
    const files = Object.values(st.drive.files).filter((f) => (!name || f.name === name) && (!parent || f.parents?.includes(parent)) && (!mime || f.mimeType === mime));
    return { files: files.map((f) => ({ id: f.id, name: f.name, webViewLink: link(f.id) })) };
  }
  if (method === "GET") {
    const f = st.drive.files[idMatch[1]];
    if (u.searchParams.get("alt") === "media") return new Response(f?.content ?? "", { status: f ? 200 : 404, headers: { "content-type": "text/plain" } });
    return { id: f.id, webViewLink: link(f.id) };
  }
  // Create or update: metadata-only, multipart (metadata + content) or media-only.
  let raw = "";
  if (init.body && typeof init.body === "object" && Symbol.asyncIterator in init.body) {
    const chunks = [];
    for await (const c of init.body) chunks.push(Buffer.from(c));
    raw = Buffer.concat(chunks).toString("latin1");
  } else if (init.body) raw = typeof init.body === "string" ? init.body : await new Response(init.body).text();
  let meta = {};
  try {
    meta = JSON.parse(raw.startsWith("{") ? raw : "{}");
  } catch {}
  const boundary = raw.match(/^--([^\r\n]+)/)?.[1];
  const parts = boundary ? raw.split("--" + boundary).slice(1, -1) : [];
  const partBody = (p) => p.replace(/^\r?\n/, "").split(/\r?\n\r?\n/).slice(1).join("\r\n\r\n").replace(/\r?\n$/, "");
  if (parts[0]) {
    try {
      meta = JSON.parse(partBody(parts[0]));
    } catch {}
  }
  const mediaOnly = u.pathname.startsWith("/upload") && u.searchParams.get("uploadType") === "media";
  const content = parts.length > 1 ? partBody(parts[1]) : mediaOnly ? raw : "";
  const id = idMatch ? idMatch[1] : "f" + st.drive.n++;
  const prev = st.drive.files[id] ?? {};
  st.drive.files[id] = { ...prev, id, name: meta.name ?? prev.name, mimeType: meta.mimeType ?? prev.mimeType, parents: meta.parents ?? prev.parents, content: content || prev.content };
  return { id, webViewLink: link(id) };
}

// ------------------------------------------------------------ router
async function mockFetch(input, init = {}) {
  const url = typeof input === "string" ? input : (input.url ?? String(input));
  const u = new URL(url);
  const method = (init.method ?? "GET").toUpperCase();
  const isGoogle = /googleapis\.com$/.test(u.host);
  if (!isGoogle) return realFetch(input, init);

  if (/oauth2|\/token$/.test(u.pathname)) return json({ access_token: "fake", expires_in: 3600, token_type: "Bearer" });
  const st = load();
  let res;
  if (u.host === "sheets.googleapis.com") {
    const text = typeof init.body === "string" ? init.body : "";
    res = sheets(st, u, method, text.startsWith("{") ? JSON.parse(text) : {});
  } else if (u.host === "www.googleapis.com" && /\/drive\/v3\/files/.test(u.pathname)) {
    res = await drive(st, u, method, init);
  } else if (u.host === "generativelanguage.googleapis.com") {
    const [kind, data] = fakeGemini(JSON.parse(String(init.body ?? "{}")));
    count(st, `gemini ${kind}`);
    res = json({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(data) }] }, finishReason: "STOP" }], modelVersion: "fake-gemini" });
  } else {
    throw new Error(`mock-google.mjs: unhandled Google API ${method} ${u.host}${u.pathname}`);
  }
  save(st);
  return res instanceof Response ? res : json(res ?? {});
}

globalThis.fetch = mockFetch;
if (process.env.MOCK_WINDOW === "0") {
  const { createRequire } = await import("node:module");
  // REPO_ROOT, not the cwd: fake-claude.mjs runs in a temp dir.
  const root = process.env.REPO_ROOT ?? process.cwd();
  const require = createRequire(join(root, "package.json"));
  const patch = (G) => {
    const orig = G.prototype._defaultAdapter;
    G.prototype._defaultAdapter = function (config) {
      return orig.call(this, { ...config, fetchImplementation: mockFetch });
    };
  };
  patch(require("gaxios").Gaxios);
  patch((await import(pathToFileURL(join(root, "node_modules/gaxios/build/esm/src/index.js")).href)).Gaxios);
} else {
  // gaxios uses window.fetch when a window exists; the scripts have none otherwise.
  globalThis.window = { fetch: mockFetch };
}
