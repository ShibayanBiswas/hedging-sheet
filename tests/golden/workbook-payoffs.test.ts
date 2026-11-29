import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { bookReturn, clientReturn, payoffModel } from "@/lib/engine/structure";
import type { HedgingResult, PayoffRow, PricingInputs } from "@/lib/engine/types";
import { toDraft } from "@/lib/inputs/draft";

import { g0Inputs } from "./cases";
import { productOf, W1, W2, W3, W4, W5, W6, WB1_PROTECTED_CALL, WB2_ACCELERATOR, WB2_MAGNIFIER, WB3_PIP, WB4_RANGE_BOUND, WB5_PRODUCTS, WB6_RANGER } from "./workbook-setups";
import { price, workbookInputs, workbookMarket, type Product, type ProductSetup, type Workbook } from "./workbooks";

/**
 * The payoff of every reference workbook, tested as a payoff (the owner's ask of 29 Nov 2026), against three things:
 *
 * 1. the workbook's own Product Description: every level it lists (J32:J53 or K32:K53, saved), and its payoff formula as
 *    written, transcribed below cell by cell and checked against those saved values first, on a dense grid of final levels from
 *    0% to 300% of the start level in 0.5% steps;
 * 2. the workbook's own option book: its saved units (Pricer row 47) at its saved rupee strikes, each a real put or call, plus
 *    its saved cash part Pricer C, on the same dense grid. Workbooks 5 and 6 have no Product Description, so this is their payoff;
 * 3. the app: the term sheet's return from the Payoff Terms rows (clientReturn) and the app's own derived book (bookReturn,
 *    Σ units × leg payoff + the cash part).
 *
 * The book spreads each Step (and each Spread whose ends round to other rupee strikes) over a band of rupee strikes, where it
 * is a straight line; there the term sheet and the book are compared only at the band's ends. Nothing else is skipped and no
 * tolerance is loosened. The three agreed exceptions are their own named cases below.
 */

const GRID = Array.from({ length: 601 }, (_, j) => j / 200);
const EXACT = 1e-12;
/** Σ units × payoff across a few dozen legs, each in floating point. */
const BOOK = 1e-9;

type Case = { label: string; inputs: PricingInputs; r: HedgingResult; wbBook?: (s: number) => number; listed?: Array<{ performance: number; saved: number }>; formula?: (p: number) => number };

/** The workbook's own book at a final level s: Pricer C plus every saved leg's units times its payoff at its saved strike. */
function savedBook(p: Product): (s: number) => number {
  const legs = p.legs.map((l) => ({ k: l.columns[0]!.strike / p.start, units: l.units ?? 0, call: l.type === "C" }));
  return (s) => legs.reduce((a, l) => a + l.units * (l.call ? Math.max(s - l.k, 0) : Math.max(l.k - s, 0)), p.decomposition.pricer_total_coupon_C);
}

function workbookCase(w: Workbook, name: string, setup: ProductSetup, formula?: (p: number) => number): Case {
  const p = productOf(w, name);
  const inputs = workbookInputs(w, p, setup);
  return { label: `${w.source} · ${name}`, inputs, r: price(inputs, workbookMarket(w)), wbBook: savedBook(p), listed: formula ? w.productDescription?.grid.points : undefined, formula };
}

// The Product Description formulas as written, with their Summary Sheet cells.
/** Workbook 1, J32: IF(p ≥ C8, D8, MAX(−100%, D8 + (p − C8) × N8)); C8 = 7%, D8 = 40%, N8 = 1.6. */
const wb1 = (p: number) => (p >= 0.07 ? 0.4 : Math.max(-1, 0.4 + (p - 0.07) * 1.6));
/**
 * Workbook 2, J32: IF(p ≥ H9, MIN(D9, (p − H9) × L9 + MIN(H9, p)), IF(p ≥ −M9, MAX(0, p), MAX(−100%, p × N9))); H9 = 13%,
 * D9 = 60%, L9 = (D9 − H9) ÷ (J9 − I9) = 5.875, M9 = 20%, N9 = 1.2.
 */
const wb2 = (p: number) => (p >= 0.13 ? Math.min(0.6, (p - 0.13) * 5.875 + Math.min(0.13, p)) : p >= -0.2 ? Math.max(0, p) : Math.max(-1, p * 1.2));
/** Workbook 3, K32: IF(p < 0, MIN(88%, −4.4 × p), 0). */
const wb3 = (p: number) => (p < 0 ? Math.min(0.88, -4.4 * p) : 0);
/**
 * Workbook 4, K35: IF(p ≥ H10, MIN(D10, (p − H10) × L10 + MIN(H10 − G10, p)), IF(p ≥ −M10, MAX(0, p − G10),
 * MAX(−100%, p × N10) − MIN(30% + p, 0))); G10 = 6%, H10 = 10%, D10 = 59%, L10 = 27.5, M10 = 20%, N10 = 1.25. K32:K34 are typed
 * from the give-back of Summary L26:O27: 30% of the coupon lost between +35% and +40%, so 59% − 6 × (p − 35%) there and 29% above.
 */
const wb4 = (p: number) => {
  if (p >= 0.35) return 0.59 - 6 * (Math.min(p, 0.4) - 0.35);
  if (p >= 0.1) return Math.min(0.59, (p - 0.1) * 27.5 + Math.min(0.04, p));
  if (p >= -0.2) return Math.max(0, p - 0.06);
  return Math.max(-1, p * 1.25) - Math.min(0.3 + p, 0);
};
/** G0 and G1, Product Description K: 2% from 125% to the first Sell strike, the rest of the Coupon to 137%; 15% protection, 1.6 below, 0.6 below 70%. */
const g0Shape = (mid: number) => (p: number) => {
  const s = 1 + p;
  if (s >= 1.37) return 1.025;
  if (s >= mid) return mid - 1.25 + ((1.025 - (mid - 1.25)) * (s - mid)) / (1.37 - mid);
  if (s >= 1.25) return s - 1.25;
  if (s >= 0.85) return 0;
  return s >= 0.7 ? 1.6 * (s - 1) : 1.6 * -0.3 + 0.6 * (s - 0.7);
};

function g0Case(label: string, strikePercents: number[], spot: number, formula: (p: number) => number): Case {
  const draft = toDraft({ ...g0Inputs(), strikePercents, spot }, "Accelerator");
  const r = computeHedgingSheet(draft as unknown as PricingInputs, seedMarketData()) as HedgingResult;
  return { label, inputs: draft as unknown as PricingInputs, r, formula };
}

const CASES: Case[] = [
  g0Case("G0 · 5 Year Sensex Accelerator", [137, 127, 125, 85, 84, 70], 76799, g0Shape(1.27)),
  g0Case("G1 · 5 Year Nifty Accelerator Rollover", [137, 136, 125, 85, 84, 70], 24264.858285714286, g0Shape(1.36)),
  workbookCase(W1, "3Y Nifty Protected Call", WB1_PROTECTED_CALL, wb1),
  workbookCase(W2, "3Y Nifty Accelerator", WB2_ACCELERATOR, wb2),
  workbookCase(W2, "3Y Nifty Magnifier", WB2_MAGNIFIER),
  workbookCase(W3, "3Y Nifty Portfolio Insurance Product (PIP)", WB3_PIP, wb3),
  workbookCase(W4, "3Y Nifty Range Bound Magnifier", WB4_RANGE_BOUND, wb4),
  ...WB5_PRODUCTS.map(({ name, setup }) => workbookCase(W5, name, setup)),
  workbookCase(W6, "Nifty Ranger (customised)", WB6_RANGER),
];

/** The bands where the book is a straight line between rupee strikes: each Step, and each Spread whose ends are not whole rupee strikes. */
function bands(c: Case): Array<[number, number]> {
  const start = c.r.structure.startLevel;
  const rupee = (x: number) => (c.inputs.roundRupeeStrikes === false ? (start * x) / 100 : Math.round((start * x) / 100)) / start;
  return (c.inputs.payoffRows as PayoffRow[]).flatMap((row): Array<[number, number]> => {
    if (row.kind === "step") return [[Math.min(rupee(row.level - row.band), (row.level - row.band) / 100), Math.max(rupee(row.level), row.level / 100)]];
    if (row.kind === "spread" && (rupee(row.lower) !== row.lower / 100 || rupee(row.upper) !== row.upper / 100)) {
      return [[Math.min(rupee(row.lower), row.lower / 100), Math.max(rupee(row.upper), row.upper / 100)]];
    }
    return [];
  });
}
const inBand = (c: Case, s: number) => bands(c).some(([lo, hi]) => s > lo + 1e-12 && s < hi - 1e-12);

/** Range Bound Magnifier, decision 9: below −80% the workbook's formula rises again; the option book is the truth. */
const RBM_ARTEFACT = (c: Case, s: number) => c.label.includes("Range Bound") && s < 0.2;

describe("the payoff of every reference workbook against the app's rows and book, 0% to 300% of the start level", () => {
  for (const c of CASES) {
    describe(c.label, () => {
      const rows = (s: number) => clientReturn(c.inputs, s - 1);
      const book = (s: number) => bookReturn(c.inputs, c.r.structure.strikes, c.r.structure.startLevel, s - 1);

      if (c.listed) {
        it(`the transcribed formula and the rows give every level the Product Description lists (${c.listed.length})`, () => {
          const misses = c.listed!.filter((pt) => !(Math.abs(c.formula!(pt.performance) - pt.saved) <= EXACT && Math.abs(rows(1 + pt.performance) - pt.saved) <= EXACT));
          expect(misses.map((pt) => `${pt.performance}: saved ${pt.saved}, formula ${c.formula!(pt.performance)}, rows ${rows(1 + pt.performance)}`)).toEqual([]);
        });
      }

      if (c.formula) {
        it("the rows give the workbook's payoff formula at every 0.5%", () => {
          const misses = GRID.filter((s) => !RBM_ARTEFACT(c, s) && !(Math.abs(rows(s) - c.formula!(s - 1)) <= EXACT)).map((s) => `${s}: rows ${rows(s)}, workbook ${c.formula!(s - 1)}`);
          expect(misses).toEqual([]);
        });
      }

      if (c.wbBook) {
        it("the app's book is the workbook's own book at every 0.5%: its units at its strikes, plus Pricer C", () => {
          const misses = GRID.filter((s) => !(Math.abs(book(s) - c.wbBook!(s)) <= BOOK)).map((s) => `${s}: app ${book(s)}, workbook ${c.wbBook!(s)}`);
          expect(misses).toEqual([]);
        });
      }

      it("the app's book pays the rows on the rupee strikes at every 0.5%, and the rows' own levels to within the rupee rounding", () => {
        const start = c.r.structure.startLevel;
        const { curve } = payoffModel(c.inputs, start);
        const exact = GRID.filter((s) => !(Math.abs(book(s) - (curve.bookValue(s) - 1)) <= BOOK)).map((s) => `${s}: book ${book(s)}, rows on rupee strikes ${curve.bookValue(s) - 1}`);
        expect(exact).toEqual([]);
        // Away from the bands, each kink moved by at most half a rupee point moves the payoff by at most |units| × 0.5 ÷ start.
        const bound = c.r.structure.strikes.reduce((a, k) => a + Math.abs(k.units), 0) * (c.inputs.roundRupeeStrikes === false ? 0 : 0.5 / start) + BOOK;
        const misses = GRID.filter((s) => !inBand(c, s) && !(Math.abs(book(s) - rows(s)) <= bound)).map((s) => `${s}: book ${book(s)}, rows ${rows(s)}`);
        expect(misses).toEqual([]);
        expect(GRID.filter((s) => !inBand(c, s)).length).toBeGreaterThan(500);
      });
    });
  }
});

describe("the three agreed exceptions, by name", () => {
  it("Range Bound Magnifier below −80%: the option book is the truth, −55% at −100%; the workbook's formula rises to −30%, a spreadsheet artefact", () => {
    const c = CASES.find((x) => x.label.includes("Range Bound"))!;
    const rows = (s: number) => clientReturn(c.inputs, s - 1);
    const book = (s: number) => bookReturn(c.inputs, c.r.structure.strikes, c.r.structure.startLevel, s - 1);
    for (let j = 0; j < 40; j++) {
      const s = j / 200;
      // The app and the workbook's own book keep losing 0.25 per point below −80%.
      expect(rows(s)).toBeCloseTo(-0.5 + 0.25 * (s - 0.2), 12);
      expect(book(s)).toBeCloseTo(rows(s), 9);
      expect(c.wbBook!(s)).toBeCloseTo(rows(s), 9);
      // MAX(−100%, 1.25p) clips before the floor term is added, so the formula as written turns up again.
      expect(c.formula!(s - 1)).toBeCloseTo(-1 - (0.3 + s - 1), 12);
      expect(c.formula!(s - 1) - rows(s)).toBeCloseTo(1.25 * (0.2 - s), 12);
    }
    expect(rows(0)).toBeCloseTo(-0.55, 12);
    expect(c.formula!(-1)).toBeCloseTo(-0.3, 12);
    // At −80% and above the two agree, as the dense grid shows.
    expect(c.formula!(-0.8)).toBeCloseTo(rows(0.2), 12);
  });

  it("Nifty Ranger: priced exactly as its rows say, the 72% coupon given back 1:1 from +45%, a loss from about +117%, −83% from +200%", () => {
    const c = CASES.find((x) => x.label.includes("Ranger"))!;
    const rows = (s: number) => clientReturn(c.inputs, s - 1);
    expect(rows(1.45)).toBeCloseTo(0.72, 12);
    expect(rows(2.17)).toBeCloseTo(0, 12);
    expect(rows(2.2)).toBeLessThan(0);
    expect(rows(3)).toBeCloseTo(-0.83, 12);
    expect(rows(3.5)).toBeCloseTo(-0.83, 12);
    // The workbook's own book says the same: its 300% call stops the give-back.
    for (const s of [1.45, 2.17, 3, 3.5]) expect(c.wbBook!(s)).toBeCloseTo(rows(s), 9);
  });

  it("PIP: the premium grows at the Premium Growth Rate, not the NBFC rate; the payoff and the book do not depend on it", () => {
    const c = CASES.find((x) => x.label.includes("PIP"))!;
    const p = productOf(W3, "3Y Nifty Portfolio Insurance Product (PIP)");
    // The golden setup feeds the NBFC rate L8 as the premium rate only to reproduce the workbook's saved pots (Pricer O8 typo).
    expect(WB3_PIP.premiumRate).toBe(Number(p.pots.L));
    expect(Number(p.pots.M)).not.toBe(Number(p.pots.L));
    const asApp = price({ ...c.inputs, premiumRate: Number(p.pots.M) }, workbookMarket(W3));
    expect(asApp.pricer.header.premiumRate).toBe(Number(p.pots.M));
    expect(asApp.summary.actualInbuilt).not.toBeCloseTo(c.r.summary.actualInbuilt, 6);
    for (const s of [0.5, 0.8, 0.9, 1, 1.2]) {
      expect(clientReturn({ ...c.inputs, premiumRate: Number(p.pots.M) }, s - 1)).toBe(clientReturn(c.inputs, s - 1));
      expect(bookReturn(asApp.inputs, asApp.structure.strikes, asApp.structure.startLevel, s - 1)).toBeCloseTo(bookReturn(c.inputs, c.r.structure.strikes, c.r.structure.startLevel, s - 1), 12);
    }
  });
});
