import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { MAX_PAYOFF_ROWS, MAX_POSITIONS } from "@/lib/engine/payoff";
import { ENGINE_TIME_LIMIT_MS } from "@/lib/engine/run-engine";
import { expiriesEvery, MAX_EXPIRIES, MAX_TENOR_DAYS } from "@/lib/engine/schedule";
import { validateStructure } from "@/lib/engine/structure";
import type { HedgeInputs, OptionPosition, PayoffRow, PricingInputs } from "@/lib/engine/types";
import { buildHedgingExcel } from "@/lib/excel/build-hedging-excel";
import { parseExpiryPaste, parsePositionPaste } from "@/lib/inputs/bulk";
import { PDF_MAX_GRID_COLUMNS, specBlocks } from "@/lib/pdf/blocks";
import { pricerGrid } from "@/lib/tables";
import type { DeskPosition } from "@/lib/inputs/draft";
import { addPosition, addRow, positionsFromDraft } from "@/lib/inputs/positions";
import { correctNumber } from "@/lib/validation/corrections";
import { validateDeskInputs } from "@/lib/validation/inputRules";

import { numbersIn } from "../golden/independent";
import { fixtureDraft } from "../helpers/draft-run";
import { fixtureInputs, FIXTURE_DATE } from "../helpers/fixture";

/**
 * Any structured product: any period up to 20 years, up to 120 observation expiries (monthly for 10 years), up to 100 option
 * positions and up to 100 payoff rows, and the older strike fields with any number of spreads.
 */
const market = seedMarketData();
const ctx = { today: "2026-11-28", spot: 82000 };
const fields = (inputs: Parameters<typeof validateDeskInputs>[0]) => validateDeskInputs(inputs, { today: ctx.today }).map((e) => `${e.field} ${e.kind}`);

describe("the limits", () => {
  it("are 120 expiries, 100 positions, 100 payoff rows and 7,300 days", () => {
    expect([MAX_EXPIRIES, MAX_POSITIONS, MAX_PAYOFF_ROWS, MAX_TENOR_DAYS]).toEqual([120, 100, 100, 7300]);
  });

  it("accept 120 monthly expiries over a 10 year tenor, and refuse 121", () => {
    const d = fixtureDraft();
    const dates = expiriesEvery(1, "2027-01-28", 120, "Sensex");
    const at = { ...d, tenorDays: 3800, expiryCount: 120, expiryDates: dates };
    expect(fields(at)).toEqual([]);
    expect(fields({ ...at, expiryCount: 121, expiryDates: [...dates, "2037-01-29"] })).toContain("expiryCount invalid");
    const paste = (n: number) => parseExpiryPaste(expiriesEvery(1, "2027-01-28", n, "Sensex").join("\n"), { valuationDate: FIXTURE_DATE, underlying: "Sensex" });
    expect(paste(120).ok).toBe(true);
    expect(paste(121).error).toBe("At most 120 expiries can be pasted; this paste has 121.");
  });

  it("accept a 20 year tenor and lower a longer one to it, with a note", () => {
    expect(fields({ ...fixtureDraft(), tenorDays: 7300 })).toEqual([]);
    expect(fields({ ...fixtureDraft(), tenorDays: 7301 })).toContain("tenorDays invalid");
    expect(correctNumber(fixtureDraft(), "tenorDays", 9000, ctx)).toEqual({ value: 7300, note: "Lowered To The Maximum, 7,300" });
  });

  it("accept 100 positions and 100 payoff rows; Add stops there; 101 of either is refused", () => {
    const d = fixtureDraft();
    let positions: DeskPosition[] = d.positions;
    for (let k = 0; k < 120; k++) positions = addPosition(positions, "default");
    expect(positions).toHaveLength(100);
    let rows = d.payoffRows;
    for (let k = 0; k < 120; k++) rows = addRow(rows, "slope", "default");
    expect(rows).toHaveLength(100);
    const typed = (n: number): OptionPosition[] => Array.from({ length: n }, (_, i) => ({ percent: 50 + i, type: "P", side: "B", quantity: 0.001 }));
    const book = (n: number): PricingInputs => ({ ...fixtureDraft(), payoffRows: [], positions: typed(n) });
    expect(validateStructure(book(100))).toEqual([]);
    expect(validateStructure(book(101)).map((e) => e.code)).toEqual(["leg-count"]);
    const flat: PayoffRow[] = Array.from({ length: 101 }, (_, i) => ({ kind: "slope", lower: 0, upper: 10 + i, slope: 0 }));
    expect(validateStructure({ ...book(1), payoffRows: flat }).map((e) => e.code)).toContain("row-count");
    expect(parsePositionPaste(Array.from({ length: 100 }, (_, i) => `${50 + i}\tPut\tBuy\t1`).join("\n")).ok).toBe(true);
    expect(parsePositionPaste(Array.from({ length: 101 }, (_, i) => `${50 + i}\tPut`).join("\n")).error).toBe("At most 100 positions can be pasted; this paste has 101.");
  });

  it("let the older strike fields carry any number of spreads: twelve price as rows", () => {
    const strikePercents = [...Array.from({ length: 12 }, (_, j) => 192 - 5 * j), 127, 85, 84, 70];
    const participations = [...Array.from({ length: 11 }, () => 1), null];
    const r = computeHedgingSheet({ ...fixtureInputs({ strikePercents, participations }) } as HedgeInputs, market);
    if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
    expect(r.structure.strikes).toHaveLength(16);
    expect(r.diagnostics.payoffBookGap).toBeLessThan(1e-9);
  });
});

/** A payoff with 40 kinks: 39 one point Spreads from 100% to 139%, their participations alternating 1 and 2. */
function staircase(): PayoffRow[] {
  return Array.from({ length: 39 }, (_, j) => ({ kind: "spread", lower: 100 + j, upper: 101 + j, participation: j % 2 ? 2 : 1 }));
}

describe("a large book: 40 positions by 60 monthly expiries over 5 years", () => {
  const draft = { ...fixtureDraft(), coupon: NaN, payoffRows: staircase(), tenorDays: 1860 };
  const positions = positionsFromDraft(draft)! as OptionPosition[];
  const inputs: PricingInputs = { ...draft, positions, expiryCount: 60, expiryDates: expiriesEvery(1, "2026-12-31", 60, "Sensex"), hedgeExpiryIndex: null };
  const started = performance.now();
  const r = computeHedgingSheet(inputs, market);
  const ms = performance.now() - started;

  it("prices every leg, finite everywhere, the book on the payoff and the goal seek converged", () => {
    if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
    expect(positions).toHaveLength(40);
    expect(r.pricer.legs).toHaveLength(2400);
    expect(numbersIn(r).filter(([, n]) => !Number.isFinite(n)).map(([p]) => p).filter((p) => !/\.(leverage|targetLevel|protectionLoss|coupon|maxCoupon)$/.test(p))).toEqual([]);
    expect(r.diagnostics.payoffBookGap).toBeLessThan(1e-9);
    expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
    expect(r.structure.payoff.cashPart).toBeCloseTo(39 * 0.01 * 1.5 - 0.01 * 0.5 * (39 % 2), 12);
    expect(r.markToMarket.rows).toHaveLength(15);
    expect(ms).toBeLessThan(ENGINE_TIME_LIMIT_MS);
  });

  it("exports to Excel with the leg grid as wide as the book", async () => {
    if (!r.ok) throw new Error("did not price");
    const wb = buildHedgingExcel(new ExcelJS.Workbook(), r, null);
    expect(wb.getWorksheet("Pricer")!.columnCount).toBeGreaterThanOrEqual(2401);
  });
});

describe("the largest book: 100 positions by 120 monthly expiries over 10 years", () => {
  it("prices within the engine's time limit", () => {
    const positions: OptionPosition[] = Array.from({ length: 100 }, (_, i) => ({ percent: 50 + i, type: i % 2 ? "C" : "P", side: i % 3 ? "B" : "S", quantity: 0.01 + (i % 7) / 1000 }));
    const inputs: PricingInputs = { ...fixtureDraft(), coupon: NaN, payoffRows: [], positions, tenorDays: 3700, expiryCount: 120, expiryDates: expiriesEvery(1, "2026-12-31", 120, "Sensex"), hedgeExpiryIndex: null };
    const started = performance.now();
    const r = computeHedgingSheet(inputs, market);
    const ms = performance.now() - started;
    if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
    expect(r.pricer.legs).toHaveLength(12000);
    expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
    expect(ms).toBeLessThan(ENGINE_TIME_LIMIT_MS);
    // The PDF prints the first 2,400 legs and says the Excel download has them all.
    const blocks = specBlocks(pricerGrid(r));
    expect(blocks.reduce((n, b) => n + b.right.length - 1, 0)).toBe(PDF_MAX_GRID_COLUMNS);
    expect(blocks[0]!.note).toContain("This PDF prints columns 1 To 2,400 of 12,000; the Excel download has every column.");
  }, 120_000);
});
