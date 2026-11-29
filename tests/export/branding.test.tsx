import fs from "node:fs";

import { renderToBuffer } from "@react-pdf/renderer";
import ExcelJS from "exceljs";
import { PDFParse } from "pdf-parse";
import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { buildHedgingExcel } from "@/lib/excel/build-hedging-excel";
import { buildSurfaceFile } from "@/lib/excel/build-surface-file";
import { BRAND_LOGO_EXT } from "@/lib/excel/export-branding";
import { EXPORT_TABS } from "@/lib/exports/tab-specs";
import type { DeskInputs } from "@/lib/inputs/draft";
import { GuidePdfDocument } from "@/lib/pdf/guide-pdf";
import { TabPdfDocument } from "@/lib/pdf/tab-pdf";
import { tabPdfProps } from "@/lib/pdf/tab-pdf-props";

import { pricedDraft } from "../helpers/draft-run";

/**
 * Every PDF and Excel download carries the Anand Rathi Wealth wordmark, public/brand/arwl-logo.png, at its own 1280 by 290
 * proportions: in every PDF's header on every page and on the Guide's cover, and on every sheet of every workbook. The browser
 * fetches the PNG; here it is read from disk, the same bytes.
 */
const LOGO = fs.readFileSync("public/brand/arwl-logo.png").toString("base64");
const RUN_AT = "2026-10-28T04:30:00.000Z";
const r = pricedDraft();
const ctx = { result: r, inputs: r.inputs as DeskInputs, market: seedMarketData(), runAt: RUN_AT, now: new Date(RUN_AT) };

/** The PDF's image objects and its text, page by page. */
async function inspect(buffer: Buffer): Promise<{ raw: string; pages: string[] }> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const { pages } = await parser.getText();
  await parser.destroy();
  return { raw: buffer.toString("latin1"), pages: pages.map((p) => p.text) };
}

/** The wordmark as an image XObject of 1280 by 290 pixels; its transparency is a second image, the soft mask, of the same size. */
const hasLogo = (raw: string) => /\/Subtype \/Image[\s\S]{0,200}?\/Width 1280[\s\S]{0,200}?\/Height 290|\/Width 1280[\s\S]{0,200}?\/Height 290[\s\S]{0,200}?\/Subtype \/Image|\/Height 290[\s\S]{0,200}?\/Width 1280/.test(raw) && raw.includes("/Subtype /Image");
/** Pages that draw an image XObject: each page's resources name it. */
const pagesWithImage = (raw: string) => (raw.match(/\/XObject\s*<<\s*\/I\d+/g) ?? []).length;

describe("the Anand Rathi Wealth wordmark in every PDF", () => {
  for (const tab of EXPORT_TABS) {
    it(`the ${tab.name} PDF draws it in the header of every page`, async () => {
      const { raw, pages } = await inspect(await renderToBuffer(<TabPdfDocument {...tabPdfProps(tab.id, ctx)} logo={LOGO} />));
      expect(hasLogo(raw)).toBe(true);
      expect(pagesWithImage(raw)).toBeGreaterThanOrEqual(pages.length);
      for (const p of pages) expect(p).toContain("Anand Rathi Wealth · Hedging Sheet");
    }, 120_000);
  }

  it("the Guide has a cover with the wordmark and its contents, then the wordmark on every page", async () => {
    const { raw, pages } = await inspect(await renderToBuffer(GuidePdfDocument({ footer: "Hedging Sheet Guide · 29-Nov-2026", logo: LOGO })));
    expect(hasLogo(raw)).toBe(true);
    expect(pagesWithImage(raw)).toBeGreaterThanOrEqual(pages.length);
    // The cover's kicker and Contents label are letter spaced, so their text reads with spaces between the letters.
    const cover = pages[0]!.replace(/\s+/g, "");
    expect(cover).toContain("ANANDRATHIWEALTH·HEDGINGSHEET·GUIDE");
    expect(cover).toContain("CONTENTS");
    expect(pages[0]).toContain("What Can And Cannot Be Replicated");
    expect(pages[0]).toContain("Hedging Sheet Manual");
    for (const p of pages.slice(1)) expect(p).toContain("Anand Rathi Wealth · Hedging Sheet");
  }, 120_000);

  it("names the firm in text when the wordmark could not be fetched, and draws no image", async () => {
    const { raw, pages } = await inspect(await renderToBuffer(<TabPdfDocument {...tabPdfProps("summary", ctx)} logo={null} />));
    expect(raw).not.toContain("/Subtype /Image");
    expect(pages[0]).toContain("ANAND RATHI");
    expect(pages[0]).toContain("Private Wealth. uncomplicated");
  });
});

/** Every sheet of a workbook, written and read back, holds the wordmark at its own proportions; the file has the PNG once. */
async function expectLogoOnEverySheet(wb: ExcelJS.Workbook) {
  const buffer = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  // The zip's directory names each part in plain text.
  const parts = buffer.toString("latin1");
  expect(parts).toMatch(/xl\/media\/image\d+\.png/);
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buffer as unknown as ArrayBuffer);
  expect(back.worksheets.length).toBe(wb.worksheets.length);
  back.worksheets.forEach((ws, n) => {
    expect(parts, ws.name).toContain(`xl/drawings/drawing${n + 1}.xml`);
    const images = ws.getImages();
    expect(images.length, ws.name).toBe(1);
    const ext = (images[0]!.range as unknown as { ext?: { width: number; height: number } }).ext;
    if (ext) expect(ext.width / ext.height, ws.name).toBeCloseTo(1280 / 290, 2);
    expect(back.getImage(Number(images[0]!.imageId)).extension).toBe("png");
  });
}

describe("the Anand Rathi Wealth wordmark on every Excel sheet", () => {
  it("is 212 by 48 pixels, the PNG's own 1280 by 290", () => {
    expect(BRAND_LOGO_EXT.width / BRAND_LOGO_EXT.height).toBeCloseTo(1280 / 290, 2);
  });

  it("the hedging workbook: every tab's sheet and the Audit sheet", async () => {
    const wb = buildHedgingExcel(new ExcelJS.Workbook(), r, LOGO, { market: seedMarketData(), runAt: "10:00 am IST" });
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([...EXPORT_TABS.map((t) => t.name), "Audit"]);
    await expectLogoOnEverySheet(wb);
  }, 120_000);

  it("the surface file Market Data downloads: Vol Surface, Surface Parameters, Rate Curve and Dividends", async () => {
    const market = seedMarketData();
    await expectLogoOnEverySheet(buildSurfaceFile(new ExcelJS.Workbook(), market.surface, market.params, { logoBase64: LOGO, asOf: "2026-10-28", premiumRate: 0.065 }));
  });

  it("the sample surface file offered for download carries it on every sheet", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync("public/samples/Hedging_Sheet_Vol_Surface_Sample.xlsx") as unknown as ArrayBuffer);
    for (const ws of wb.worksheets) expect(ws.getImages().length, ws.name).toBe(1);
  });
});
