import { describe, expect, it } from "vitest";

import type { PayoffRow } from "@/lib/engine/types";
import { exampleFacts, WORKBOOK_EXAMPLES } from "@/lib/manual/content";

import { productOf, W1, W2, W3, W4, W5, W6, WB1_PROTECTED_CALL, WB2_ACCELERATOR, WB2_MAGNIFIER, WB3_PIP, WB4_RANGE_BOUND, WB5_PRODUCTS, WB6_RANGER } from "./workbook-setups";
import type { ProductSetup, Workbook } from "./workbooks";

/** The manual's workbook examples are the golden setups, row for row, and their kinks are each workbook's Pricer row 47. */
const GOLDEN: Array<[Workbook, string, ProductSetup]> = [
  [W1, "3Y Nifty Protected Call", WB1_PROTECTED_CALL],
  [W2, "3Y Nifty Accelerator", WB2_ACCELERATOR],
  [W2, "3Y Nifty Magnifier", WB2_MAGNIFIER],
  [W3, "3Y Nifty Portfolio Insurance Product (PIP)", WB3_PIP],
  [W4, "3Y Nifty Range Bound Magnifier", WB4_RANGE_BOUND],
  [W5, "2019 Uncapped Accelerator", WB5_PRODUCTS.find((p) => p.name === "2019 Uncapped Accelerator")!.setup],
  [W6, "Nifty Ranger (customised)", WB6_RANGER],
];

const close = (a: PayoffRow, b: PayoffRow) =>
  a.kind === b.kind && Object.keys(a).every((k) => {
    const x = (a as Record<string, unknown>)[k];
    const y = (b as Record<string, unknown>)[k];
    return typeof x === "number" && typeof y === "number" ? Math.abs(x - y) < 1e-9 : x === y;
  });

describe("the manual's six reference workbooks", () => {
  GOLDEN.forEach(([w, name, setup], i) => {
    it(name, () => {
      const ex = WORKBOOK_EXAMPLES[i]!;
      expect(ex.rows.length).toBe(setup.rows.length);
      ex.rows.forEach((r, j) => expect(close(r, setup.rows[j]!), `${name} row ${j + 1}`).toBe(true));
      expect(ex.anchor).toEqual(setup.anchor ?? { kind: "start", value: 0 });
      const p = productOf(w, name);
      expect(ex.start).toBe(p.start);
      // Every non-zero leg of the workbook is a kink the manual names, with its units.
      const kinks = exampleFacts(ex).kinks.join(" · ");
      for (const l of p.legs.filter((l) => Math.abs(l.units ?? 0) > 1e-9)) expect(kinks, `${name} ${l.pct}%`).toContain(`${+l.pct.toFixed(4)}% ${l.units! < 0 ? "Sell" : "Buy"} ${+Math.abs(l.units!).toFixed(4)}`);
    });
  });
});
