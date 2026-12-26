/**
 * Google Sheets access via a service account.
 *
 * Design rules (see schema.ts): rows are addressed by `id`, columns by header
 * name, and writes are batched so a daily run stays well under the Sheets
 * API quota (~60 write requests/minute).
 */
import { auth as gauth, sheets as sheetsApi, type sheets_v4 } from "@googleapis/sheets";
import { jsonEnv, requireEnv } from "./env";
import { NUMERIC_COLUMNS, TABS, type Row, type TabName } from "./schema";

export interface ServiceAccountKey {
  client_email: string;
  private_key: string;
}

export function serviceAccountEmail(): string {
  return jsonEnv<ServiceAccountKey>("GOOGLE_SERVICE_ACCOUNT_JSON").client_email;
}

let client: sheets_v4.Sheets | null = null;
function api(): sheets_v4.Sheets {
  if (client) return client;
  const key = jsonEnv<ServiceAccountKey>("GOOGLE_SERVICE_ACCOUNT_JSON");
  const jwt = new gauth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  client = sheetsApi({ version: "v4", auth: jwt });
  return client;
}

/** Column index (0-based) -> A1 letters. */
export function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/**
 * Cell value for a column. Numeric columns are sent as numbers; everything else
 * as text. Writes use valueInputOption RAW, so text starting with "=" (e.g. from a
 * job description) is never evaluated as a formula. Long text is capped below
 * the 50,000-character cell limit.
 */
function cell(v: unknown, column: string): string | number {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (NUMERIC_COLUMNS.has(column) && /^-?\d+(\.\d+)?$/.test(s.trim())) return Number(s);
  return s.length > 49_000 ? s.slice(0, 49_000) : s;
}

export interface TabData {
  headers: string[];
  /** Rows keyed by header; `_row` is the 1-based sheet row number. */
  rows: (Row & { _row: string })[];
}

export class Sheet {
  constructor(readonly spreadsheetId = requireEnv("GOOGLE_SHEET_ID", "Create a Google Sheet and share it with the service account.")) {}

  get api() {
    return api();
  }

  async read(tab: TabName): Promise<TabData> {
    const res = await api().spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `'${tab}'`,
      valueRenderOption: "FORMATTED_VALUE",
    });
    const values = (res.data.values ?? []) as string[][];
    const headers = values[0] ?? [];
    const rows = values.slice(1).map((r, i) => {
      const row: Row & { _row: string } = { _row: String(i + 2) };
      headers.forEach((h, j) => (row[h] = r[j] ?? ""));
      return row;
    });
    return { headers, rows };
  }

  /** Appends rows, mapping keys to the tab's actual header order (by name). */
  async append(tab: TabName, rows: Row[], headers?: string[]): Promise<void> {
    if (!rows.length) return;
    const hdr = headers ?? (await this.read(tab)).headers;
    if (!hdr.length) throw new Error(`Tab "${tab}" has no header row. Run: npm run sheet:setup`);
    // Chunk to keep request bodies small.
    for (let i = 0; i < rows.length; i += 500) {
      await api().spreadsheets.values.append({
        spreadsheetId: this.spreadsheetId,
        range: `'${tab}'!A1`,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: rows.slice(i, i + 500).map((r) => hdr.map((h) => cell(r[h], h))) },
      });
    }
  }

  /**
   * Updates specific cells of existing rows, located by `id` (or another key
   * column), in one batched request. Unknown ids are reported, not created.
   */
  async updateByKey(tab: TabName, updates: { key: string; values: Row }[], keyColumn = "id"): Promise<string[]> {
    if (!updates.length) return [];
    const { headers, rows } = await this.read(tab);
    const rowOf = new Map(rows.map((r) => [r[keyColumn], r._row]));
    const missing: string[] = [];
    const data: sheets_v4.Schema$ValueRange[] = [];
    for (const u of updates) {
      const rowNum = rowOf.get(u.key);
      if (!rowNum) {
        missing.push(u.key);
        continue;
      }
      for (const [col, val] of Object.entries(u.values)) {
        const j = headers.indexOf(col);
        if (j < 0) throw new Error(`Column "${col}" not found in tab "${tab}". Run: npm run sheet:setup`);
        data.push({ range: `'${tab}'!${colLetter(j)}${rowNum}`, values: [[cell(val, col)]] });
      }
    }
    for (let i = 0; i < data.length; i += 1000) {
      await api().spreadsheets.values.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { valueInputOption: "RAW", data: data.slice(i, i + 1000) },
      });
    }
    return missing;
  }

  /**
   * Deletes rows by key. Only for small settings tabs (exclusions); job rows
   * are never deleted (set status=excluded instead).
   */
  async deleteByKey(tab: "exclusions", keys: { column: string; value: string }[]): Promise<number> {
    const { rows } = await this.read(tab);
    const rowNums = rows
      .filter((r) => keys.some((k) => r[k.column] === k.value))
      .map((r) => Number(r._row))
      .sort((a, b) => b - a); // bottom-up so indexes stay valid
    if (!rowNums.length) return 0;
    const meta = await api().spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: "sheets.properties" });
    const sheetId = meta.data.sheets?.find((s) => s.properties?.title === tab)?.properties?.sheetId;
    if (sheetId === undefined || sheetId === null) throw new Error(`tab ${tab} not found`);
    await api().spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { requests: rowNums.map((n) => ({ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n } } })) },
    });
    return rowNums.length;
  }

  /** Replaces all data rows of a tab (used only for derived tabs like `skills`). */
  async replaceAll(tab: TabName, rows: Row[]): Promise<void> {
    const headers = TABS[tab].map((c) => c.name);
    await api().spreadsheets.values.clear({ spreadsheetId: this.spreadsheetId, range: `'${tab}'!A2:ZZ` });
    await this.append(tab, rows, headers);
  }
}
