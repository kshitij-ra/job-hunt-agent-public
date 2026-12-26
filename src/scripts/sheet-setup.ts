/**
 * npm run sheet:setup
 *
 * Prepares the Google Sheet. Safe to run any number of times:
 *  - creates missing tabs
 *  - writes the header row; if a tab already has headers, missing columns are
 *    APPENDED at the end (existing columns are never moved or renamed)
 *  - header notes, frozen + bold header row, dropdowns for enum columns,
 *    colour scale on final_score
 * Existing data is never modified.
 */
import type { sheets_v4 } from "@googleapis/sheets";
import { Sheet, colLetter, serviceAccountEmail } from "../lib/sheets";
import { TABS, type TabName } from "../lib/schema";

async function main() {
  const sheet = new Sheet();
  const api = sheet.api;
  const id = sheet.spreadsheetId;

  let meta;
  try {
    meta = await api.spreadsheets.get({ spreadsheetId: id });
  } catch (e: any) {
    if (e?.code === 403 || e?.code === 404) {
      throw new Error(
        `Can't open the sheet. Share it (Editor) with the service account: ${serviceAccountEmail()}\n(${e.message})`,
      );
    }
    throw e;
  }
  const existing = new Map((meta.data.sheets ?? []).map((s) => [s.properties!.title!, s]));

  // 1. Create missing tabs.
  const toAdd = (Object.keys(TABS) as TabName[]).filter((t) => !existing.has(t));
  if (toAdd.length) {
    await api.spreadsheets.batchUpdate({
      spreadsheetId: id,
      requestBody: { requests: toAdd.map((title) => ({ addSheet: { properties: { title } } })) },
    });
    console.log(`Created tabs: ${toAdd.join(", ")}`);
    meta = await api.spreadsheets.get({ spreadsheetId: id });
  }
  const sheetsByTitle = new Map((meta.data.sheets ?? []).map((s) => [s.properties!.title!, s]));

  const requests: sheets_v4.Schema$Request[] = [];
  for (const tab of Object.keys(TABS) as TabName[]) {
    const s = sheetsByTitle.get(tab)!;
    const sheetId = s.properties!.sheetId!;
    const defs = TABS[tab];

    // 2. Headers: keep existing order, append any missing columns.
    const cur = await api.spreadsheets.values.get({ spreadsheetId: id, range: `'${tab}'!1:1` });
    const headers: string[] = (cur.data.values?.[0] as string[]) ?? [];
    const missing = defs.map((d) => d.name).filter((n) => !headers.includes(n));
    if (missing.length) {
      const start = headers.length;
      const needCols = start + missing.length;
      const gridCols = s.properties!.gridProperties?.columnCount ?? 26;
      if (needCols > gridCols) {
        await api.spreadsheets.batchUpdate({
          spreadsheetId: id,
          requestBody: { requests: [{ appendDimension: { sheetId, dimension: "COLUMNS", length: needCols - gridCols } }] },
        });
      }
      await api.spreadsheets.values.update({
        spreadsheetId: id,
        range: `'${tab}'!${colLetter(start)}1`,
        valueInputOption: "RAW",
        requestBody: { values: [missing] },
      });
      headers.push(...missing);
      console.log(`${tab}: added columns ${missing.join(", ")}`);
    }

    // 3. Freeze + bold header row.
    requests.push({
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
        fields: "gridProperties.frozenRowCount",
      },
    });
    requests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: "userEnteredFormat.textFormat.bold",
      },
    });

    // 4. Header notes + dropdowns, by column NAME.
    for (const def of defs) {
      const j = headers.indexOf(def.name);
      requests.push({
        updateCells: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: j, endColumnIndex: j + 1 },
          rows: [{ values: [{ note: def.note }] }],
          fields: "note",
        },
      });
      if (def.enum) {
        requests.push({
          setDataValidation: {
            range: { sheetId, startRowIndex: 1, startColumnIndex: j, endColumnIndex: j + 1 },
            rule: {
              condition: { type: "ONE_OF_LIST", values: def.enum.map((v) => ({ userEnteredValue: v })) },
              strict: true,
              showCustomUi: true,
            },
          },
        });
      }
    }

    // 5. Colour scale on final_score (jobs tab). Remove our old rule first so reruns don't stack.
    if (tab === "jobs") {
      const rules = s.conditionalFormats ?? [];
      for (let i = rules.length - 1; i >= 0; i--) requests.push({ deleteConditionalFormatRule: { sheetId, index: i } });
      const j = headers.indexOf("final_score");
      requests.push({
        addConditionalFormatRule: {
          index: 0,
          rule: {
            ranges: [{ sheetId, startRowIndex: 1, startColumnIndex: j, endColumnIndex: j + 1 }],
            gradientRule: {
              minpoint: { type: "NUMBER", value: "40", color: { red: 0.96, green: 0.8, blue: 0.8 } },
              midpoint: { type: "NUMBER", value: "65", color: { red: 1, green: 0.95, blue: 0.75 } },
              maxpoint: { type: "NUMBER", value: "90", color: { red: 0.75, green: 0.9, blue: 0.75 } },
            },
          },
        },
      });
    }
  }
  await api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } });

  // Remove the default empty "Sheet1" if it's still there and empty.
  const sheet1 = sheetsByTitle.get("Sheet1");
  if (sheet1) {
    const v = await api.spreadsheets.values.get({ spreadsheetId: id, range: "'Sheet1'" });
    if (!v.data.values?.length) {
      await api.spreadsheets.batchUpdate({
        spreadsheetId: id,
        requestBody: { requests: [{ deleteSheet: { sheetId: sheet1.properties!.sheetId! } }] },
      });
    }
  }
  console.log(`Sheet ready: https://docs.google.com/spreadsheets/d/${id}/edit`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
