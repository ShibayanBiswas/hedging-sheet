import fs from "node:fs";

import ExcelJS from "exceljs";
import type { Download } from "@playwright/test";

import { expect, test } from "./fixtures";
import { downloadExcel } from "./support/excel";

/**
 * On the built app, every download fetches the Anand Rathi Wealth wordmark from public/brand and carries it: a tab PDF, the
 * Guide PDF, the hedging workbook on every sheet, and the surface file on every sheet.
 */
test.use({ reducedMotion: "reduce" });

const bytes = async (d: Download) => fs.readFileSync(await d.path());
/** The wordmark is a 1280 by 290 image XObject in the PDF. */
const pdfHasLogo = (b: Buffer) => /\/Width 1280/.test(b.toString("latin1")) && /\/Height 290/.test(b.toString("latin1")) && b.toString("latin1").includes("/Subtype /Image");

async function everySheetHasLogo(file: string | Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((typeof file === "string" ? fs.readFileSync(file) : file) as unknown as ArrayBuffer);
  expect(wb.worksheets.length).toBeGreaterThan(0);
  for (const ws of wb.worksheets) expect(ws.getImages().length, ws.name).toBe(1);
}

test.describe("Branded downloads", () => {
  test("a tab PDF and the Guide draw the wordmark; the workbook and the surface file carry it on every sheet", async ({ page, inputs, nav }) => {
    await inputs.goto();
    await inputs.run();
    await nav.go("summary");
    const [summary] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-pdf-summary").click()]);
    expect(pdfHasLogo(await bytes(summary))).toBe(true);

    const { file } = await downloadExcel(page);
    await everySheetHasLogo(file);

    await nav.go("logic-atlas");
    const [guide] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-guide").click()]);
    expect(pdfHasLogo(await bytes(guide))).toBe(true);

    await nav.go("market-data");
    const [surface] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-surface").click()]);
    await everySheetHasLogo(await bytes(surface));
  });
});
