import { renderToBuffer } from "@react-pdf/renderer";
import { PDFParse } from "pdf-parse";
import { describe, expect, it } from "vitest";

import { MANUAL } from "@/lib/manual/content";
import { GuidePdfDocument } from "@/lib/pdf/guide-pdf";

/** The Guide button's PDF: the manual from the same content, every section, the worked examples and page numbers. */
describe("the Guide PDF", () => {
  it("prints every section of the manual and the worked examples", async () => {
    const buffer = await renderToBuffer(<GuidePdfDocument footer="Hedging Sheet Guide · 29-Nov-2026" />);
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    const result = await parser.getText();
    await parser.destroy();
    const text = result.text.replace(/\s+/g, " ");
    const missing = MANUAL.map((s) => s.title).filter((t) => !text.includes(t));
    expect(missing).toEqual([]);
    for (const t of ["How To Input And Replicate Any Option Position Structure As A Structured Product", "137% Sell 10.05", "Nifty Ranger Customized", "PIP 3 Yr", "Seagull, Typed As Positions"]) expect(text).toContain(t);
    expect(result.pages.length).toBeGreaterThan(5);
    result.pages.forEach((p, i) => expect(p.text).toContain(`Page ${i + 1} Of ${result.pages.length}`));
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  }, 60_000);
});
