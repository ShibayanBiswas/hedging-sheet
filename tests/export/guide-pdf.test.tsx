import { renderToBuffer } from "@react-pdf/renderer";
import { PDFParse } from "pdf-parse";
import { beforeAll, describe, expect, it } from "vitest";

import { FIELD_HELP, MANUAL, MANUAL_SUBTITLE, MANUAL_TITLE, STORIES } from "@/lib/manual/content";
import { GuidePdfDocument } from "@/lib/pdf/guide-pdf";

/**
 * The Guide button's PDF: the manual from the same content, a cover and a contents page whose page numbers are where each section
 * starts, every section and field, the stories and the worked examples, the four kinds of box, and Page x Of y on every page.
 */
let pages: string[] = [];
let text = "";
let raw = "";

beforeAll(async () => {
  const buffer = await renderToBuffer(GuidePdfDocument({ footer: "Hedging Sheet Guide · 29-Nov-2026" }));
  raw = buffer.toString("latin1");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const result = await parser.getText();
  await parser.destroy();
  pages = result.pages.map((p) => p.text);
  text = result.text.replace(/\s+/g, " ");
}, 120_000);

/** Letter-spaced capitals read with spaces between the letters, so they are matched without any. */
const tight = (s: string) => s.replace(/\s+/g, "");

describe("the Guide PDF", () => {
  it("prints every section of the manual, every field's help and the worked examples", () => {
    const missing = MANUAL.map((s) => s.title).filter((t) => !text.includes(t));
    expect(missing).toEqual([]);
    for (const t of [MANUAL_SUBTITLE, "137% Sell 10.05", "Nifty Ranger Customized", "Portfolio Insurance Product 3 Yr", "Seagull, Typed As Positions"]) expect(text).toContain(t);
    for (const h of Object.values(FIELD_HELP)) expect(text, h.title).toContain(h.title);
    for (const s of STORIES) expect(text).toContain(s.example.title);
    expect(pages.length).toBeGreaterThan(20);
    pages.forEach((p, i) => expect(p).toContain(`Page ${i + 1} Of ${pages.length}`));
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("opens with a cover, then a contents page whose numbers are the pages each section starts on", () => {
    expect(pages[0]).toContain(MANUAL_TITLE);
    expect(pages[1]).toContain("Contents");
    for (const section of MANUAL) {
      const line = new RegExp(`${section.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d+)`).exec(pages[1]!.replace(/\s+/g, " "));
      expect(line, section.title).not.toBeNull();
      const at = Number(line![1]);
      // The heading of an input step prints its number in a badge beside its name.
      const heading = section.title.replace(/^\d /, "");
      expect(pages[at - 1]!.replace(/\s+/g, " "), `${section.title} on page ${at}`).toContain(heading);
    }
  });

  it("opens each of the five parts with its band, and marks Tip, Example, For The Desk and Watch Out boxes by name", () => {
    const all = tight(text);
    for (let n = 1; n <= 5; n++) expect(all).toContain(`PART${n}OF5`);
    for (const name of ["TIP", "EXAMPLE", "FORTHEDESK", "WATCHOUT", "THECLIENTWANTS", "SOWEENTER", "THEHEDGINGSHEETBUILDS", "RESULT", "WHATTHISSTEPDOES", "IFYOURAISEORLOWERIT"]) expect(all).toContain(name);
  });

  it("carries a bookmark for every part and section, and links the contents to them", () => {
    expect(raw).toContain("/Outlines");
    expect(raw).toContain("/UseOutlines");
    expect((raw.match(/\/Dest\b|\/D \[/g) ?? []).length).toBeGreaterThanOrEqual(MANUAL.length);
  });
});
