import ExcelJS from "exceljs";
import { afterAll, describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { compilePayoff } from "@/lib/engine/payoff";
import { resolvePayoff } from "@/lib/engine/structure";
import type { HedgingResult, MarketData, PayoffRow, PositionType } from "@/lib/engine/types";
import { buildHedgingExcel } from "@/lib/excel/build-hedging-excel";
import { EXPORT_TABS, tabSpecs } from "@/lib/exports/tab-specs";
import { draftOf } from "@/lib/inputs/draft";
import type { AnySpec, CellKind, CellValue } from "@/lib/tables";

import { pricedDraft } from "../helpers/draft-run";
import { G0_OPTIONS, g0Inputs, run } from "./cases";
import { numbersIn } from "./independent";
import { productOf, W1, W2, W3, W4, W5, W6, WB1_PROTECTED_CALL, WB2_ACCELERATOR, WB2_MAGNIFIER, WB3_PIP, WB4_RANGE_BOUND, WB5_PRODUCTS, WB6_RANGER } from "./workbook-setups";
import { price, workbookInputs, workbookMarket, type ProductSetup, type Workbook } from "./workbooks";

/**
 * The accounting of every priced case, checked as identities the desk can read: the totals are the sums of their legs, the pots
 * add up to the money raised and grow to the maturity amount, every % view agrees with its amount view, the positions pay the
 * payoff at every sample level, the Excel download holds the numbers the screen shows, and no number is NaN, Infinity or blank
 * where one is due. Each identity counts its checks; the counts print at the end. The workbook values themselves are held by
 * the golden tests beside this file.
 */

type Case = { name: string; r: HedgingResult; market: MarketData };

const CRORE = 1e7;

function workbookCase(w: Workbook, name: string, setup: ProductSetup): Case {
  const market = workbookMarket(w);
  return { name, r: price(workbookInputs(w, productOf(w, name), setup), market), market };
}

const CASES: Case[] = [
  { name: "G0, the default Accelerator", r: run(g0Inputs(), undefined, G0_OPTIONS), market: seedMarketData() },
  { name: "The default product as the Inputs page holds it", r: pricedDraft(), market: seedMarketData() },
  workbookCase(W1, "3Y Nifty Protected Call", WB1_PROTECTED_CALL),
  workbookCase(W2, "3Y Nifty Accelerator", WB2_ACCELERATOR),
  workbookCase(W2, "3Y Nifty Magnifier", WB2_MAGNIFIER),
  workbookCase(W3, "3Y Nifty Portfolio Insurance Product (PIP)", WB3_PIP),
  workbookCase(W4, "3Y Nifty Range Bound Magnifier", WB4_RANGE_BOUND),
  ...WB5_PRODUCTS.map(({ name, setup }) => workbookCase(W5, name, setup)),
  workbookCase(W6, "Nifty Ranger (customised)", WB6_RANGER),
];

/** Each identity's checks and misses, printed when the file ends. */
const tally = new Map<string, { checks: number; misses: string[] }>();

function check(identity: string, label: string, got: number, want: number, tol = 1e-9) {
  const t = tally.get(identity) ?? { checks: 0, misses: [] };
  t.checks += 1;
  const ok = Number.isFinite(got) && Number.isFinite(want) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want));
  if (!ok) t.misses.push(`${label}: ${got} against ${want}`);
  tally.set(identity, t);
}

const missesOf = (identity: string) => tally.get(identity)?.misses ?? [];

/** What one position pays at expiry, per unit, at a level s of the start: a parity Call pays as its Put. Written here, not imported. */
function legPayoff(type: PositionType, parity: boolean, k: number, s: number): number {
  if (type === "F") return s - k;
  if (type === "P") return Math.max(k - s, 0);
  return Math.max(s - k, 0) - (parity ? s - k : 0);
}

const NUMERIC: CellKind[] = ["crore", "rupee", "percent", "number", "integer", "greek", "vol"];

/** The Summary's options table closes with these rows: a label, no strike, units, quantity or price of their own. */
const MARKER_ROWS = ["Total", "Futures Adjustment For Call Strikes"];

/** Every cell of the specs that holds a number kind, with where it sits; marker says it is in a Total or futures row. */
function numberCells(specs: AnySpec[]): Array<{ where: string; value: CellValue; marker?: boolean }> {
  const out: Array<{ where: string; value: CellValue; marker?: boolean }> = [];
  for (const spec of specs) {
    if ("columns" in spec) {
      for (const [i, row] of spec.rows.entries()) {
        const marker = Object.values(row).some((v) => typeof v === "string" && MARKER_ROWS.includes(v));
        for (const c of spec.columns) if (NUMERIC.includes(c.kind)) out.push({ where: `${spec.id} row ${i + 1} ${c.label}`, value: row[c.key] ?? null, marker });
      }
    } else if ("items" in spec) {
      for (const item of spec.items) if (NUMERIC.includes(item.kind)) out.push({ where: `${spec.id} ${item.label}`, value: item.value });
    } else {
      for (const row of spec.rows) if (NUMERIC.includes(row.kind)) row.values.forEach((v, i) => out.push({ where: `${spec.id} ${row.label} #${i + 1}`, value: v }));
    }
  }
  return out;
}

describe("accounting reconciliation", { timeout: 300_000 }, () => {
  it(`prices all ${CASES.length} cases`, () => {
    expect(CASES.map((c) => c.r.ok)).toEqual(CASES.map(() => true));
  });

  it("the premium is the sum of the legs, the Summary's total is the Pricer's, and the hedge premium is its quantity times its price", () => {
    for (const { name, r } of CASES) {
      const x = r.pricer.header;
      const legs = r.pricer.halves * r.pricer.legs.reduce((acc, l) => acc - l.contracts * l.price + l.futuresAdjustment, 0);
      check("Premium = Sum Of Legs", `${name}: Pricer premium`, x.premium, legs);
      check("Premium = Sum Of Legs", `${name}: Summary total premium`, r.summary.totalPremiumCr * CRORE, x.premium, 1e-9);
      check("Premium = Sum Of Legs", `${name}: Summary strikes plus futures`, r.summary.legs.reduce((a, l) => a + l.premiumCr, 0) + r.summary.futuresAdjustmentCr, r.summary.totalPremiumCr);
      check("Premium = Sum Of Legs", `${name}: Product Description premium`, r.productDescription.premiumCr * CRORE, x.premium);
      check("Premium = Sum Of Legs", `${name}: hedge premium`, r.summary.hedgePremiumCr, (-r.summary.hedgeQuantityLakh * 1e5 * r.summary.hedgePrice) / CRORE);
      check("Premium = Sum Of Legs", `${name}: Product Description hedge premium`, r.productDescription.greeks.hedgePremiumCr, r.summary.hedgePremiumCr);
    }
    expect(missesOf("Premium = Sum Of Legs")).toEqual([]);
  });

  it("the costs are their rates times the money raised, and the pots add up to it", () => {
    for (const { name, r } of CASES) {
      const x = r.pricer.header;
      const pd = r.productDescription;
      check("Costs And Pots Add Up", `${name}: money raised`, x.mobilisation, r.inputs.notionalCr * CRORE);
      check("Costs And Pots Add Up", `${name}: transaction cost`, x.transactionCostInr, x.productCost * x.mobilisation);
      check("Costs And Pots Add Up", `${name}: NBFC + Inbuilt + costs + margin`, x.nbfcAmount + x.inbuiltInr + x.transactionCostInr + x.margin, x.mobilisation);
      check("Costs And Pots Add Up", `${name}: Product Description pots`, pd.nbfcCr + pd.inbuiltCr + x.transactionCostInr / CRORE + pd.marginCr, pd.initialInvestment);
      check("Costs And Pots Add Up", `${name}: issuance and transaction cost in crore`, pd.issuanceCostCr + pd.transactionCostCr, pd.initialInvestment * (r.inputs.issuanceCost + r.inputs.transactionCost));
    }
    expect(missesOf("Costs And Pots Add Up")).toEqual([]);
  });

  it("the pots grow to the maturity amount, and the coupon is what it pays on the money raised", () => {
    for (const { name, r } of CASES) {
      const x = r.pricer.header;
      const pd = r.productDescription;
      const years = x.tenorDays / 365;
      check("Pots Grow To Maturity", `${name}: final pots`, pd.finalNbfcCr + pd.finalPremiumCr + pd.finalMarginCr, pd.maturityCr);
      check("Pots Grow To Maturity", `${name}: NBFC growth`, pd.finalNbfcCr, pd.nbfcCr * (1 + x.nbfcRate) ** years);
      check("Pots Grow To Maturity", `${name}: premium growth`, pd.finalPremiumCr, pd.premiumCr * (1 + x.premiumRate) ** years);
      check("Pots Grow To Maturity", `${name}: maturity amount`, pd.maturityCr * CRORE, x.payout);
      if (!r.structure.payoff.bookOnly) check("Pots Grow To Maturity", `${name}: achieved coupon`, x.payout / x.mobilisation - 1, x.achievedCoupon);
      check("Pots Grow To Maturity", `${name}: goal seek residual`, Math.abs(r.diagnostics.goalSeekResidual) < 1e-6 ? 0 : r.diagnostics.goalSeekResidual, 0);
    }
    expect(missesOf("Pots Grow To Maturity")).toEqual([]);
  });

  it("every % view agrees with its amount view, the Start Level being 100%", () => {
    for (const { name, r } of CASES) {
      const x = r.pricer.header;
      const pd = r.productDescription;
      const start = r.structure.startLevel;
      const round = r.inputs.roundRupeeStrikes !== false;
      const rupee = (percent: number) => (round ? Math.round((start * percent) / 100) : (start * percent) / 100);
      check("% Agrees With Amount", `${name}: 100% is the Start Level`, rupee(100), start);
      check("% Agrees With Amount", `${name}: Inbuilt`, x.inbuiltInr, x.actualInbuilt * x.mobilisation);
      check("% Agrees With Amount", `${name}: Inbuilt in crore`, pd.inbuiltCr, pd.initialInvestment * x.actualInbuilt);
      check("% Agrees With Amount", `${name}: margin`, pd.marginCr * CRORE, x.margin);
      check("% Agrees With Amount", `${name}: margin share`, r.summary.margin * x.mobilisation, x.margin);
      check("% Agrees With Amount", `${name}: NBFC`, pd.nbfcCr * CRORE, x.nbfcAmount);
      for (const slot of r.structure.strikes) check("% Agrees With Amount", `${name}: strike ${slot.percent}%`, slot.strike, rupee(slot.percent));
      for (const row of pd.payoff) check("% Agrees With Amount", `${name}: maturity value at ${row.performance}`, row.maturityValueCr, pd.initialInvestment * (1 + row.clientReturn));
    }
    expect(missesOf("% Agrees With Amount")).toEqual([]);
  });

  it("the positions pay the payoff at every sample level: the cash part, the futures left over and each leg's payoff at expiry", () => {
    for (const { name, r } of CASES) {
      const p = r.structure.payoff;
      if (p.bookOnly) continue;
      const start = r.structure.startLevel;
      const resolved = resolvePayoff(r.inputs);
      // The rows with every Spread's participation resolved, so the curve needs no Coupon to solve one.
      const rows = p.rows.map((row): PayoffRow => (row.kind === "spread" ? { kind: "spread", lower: row.lower, upper: row.upper, participation: row.participation } : row));
      const curve = compilePayoff(rows, resolved.anchor, r.inputs.coupon, start, r.inputs.roundRupeeStrikes !== false);
      const legs = (s: number) => r.structure.strikes.reduce((acc, slot) => acc + slot.units * legPayoff(slot.optionType, slot.parityFutures, slot.strike / start, s), p.cashPart + p.residualFutures * (s - 1));
      const levels = new Set<number>(r.productDescription.payoff.map((row) => 1 + row.performance));
      for (const slot of r.structure.strikes) for (const d of [-0.005, 0, 0.005]) levels.add(slot.strike / start + d);
      const top = Math.max(1, ...r.structure.strikes.map((s) => s.percent / 100)) + 0.2;
      for (let s = 0.01; s <= top; s += 0.01) levels.add(Math.round(s * 1e6) / 1e6);
      for (const s of levels) if (s > 0) check("Payoff = Sum Of Leg Payoffs", `${name}: at ${(s * 100).toFixed(2)}%`, legs(s), curve.bookValue(s) - 1, 1e-9);
    }
    expect(missesOf("Payoff = Sum Of Leg Payoffs")).toEqual([]);
  });

  it("the Excel download holds every number the screen shows, in full", async () => {
    for (const { name, r, market } of CASES) {
      const wb = new ExcelJS.Workbook();
      buildHedgingExcel(wb, r, null, { market });
      const ctx = { result: r, inputs: draftOf(r.inputs), market };
      for (const tab of EXPORT_TABS) {
        const sheet = wb.getWorksheet(tab.name)!;
        const inSheet: number[] = [];
        sheet.eachRow((row) => row.eachCell((cell) => void (typeof cell.value === "number" && inSheet.push(cell.value))));
        const sorted = inSheet.sort((a, b) => a - b);
        for (const cell of numberCells(tabSpecs(tab.id, ctx))) {
          const n = Number(cell.value);
          if (cell.value == null || cell.value === "" || !Number.isFinite(n)) continue;
          const want = Object.is(n, -0) ? 0 : n;
          // The nearest number the sheet holds: the screen's own value, written in full.
          let lo = 0;
          let hi = sorted.length - 1;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (sorted[mid]! < want) lo = mid + 1;
            else hi = mid;
          }
          const near = [sorted[lo - 1], sorted[lo]].filter((v): v is number => v != null).reduce((b, v) => (Math.abs(v - want) < Math.abs(b - want) ? v : b), Infinity);
          check("Excel = Screen", `${name}: ${tab.name} ${cell.where}`, near, want, 1e-12);
        }
      }
    }
    expect(missesOf("Excel = Screen")).toEqual([]);
  });

  it("no NaN, Infinity or blank reaches a result, or a table cell where a number is due", () => {
    for (const { name, r, market } of CASES) {
      const bad = numbersIn(r).filter(([path, n]) => !Number.isFinite(n) && !notApplicable(r, path));
      check("No NaN, Infinity Or Blank", `${name}: result values ${bad.map(([p]) => p).join(", ")}`, bad.length, 0, 0);
      const ctx = { result: r, inputs: draftOf(r.inputs), market };
      for (const tab of EXPORT_TABS.filter((t) => !["inputs", "market-data", "logic-atlas"].includes(t.id))) {
        const blanks = numberCells(tabSpecs(tab.id, ctx)).filter((c) => (c.value == null || c.value === "" || !Number.isFinite(Number(c.value))) && !c.marker && !notApplicable(r, c.where));
        check("No NaN, Infinity Or Blank", `${name}: ${tab.name} blanks ${blanks.map((b) => b.where).join(", ")}`, blanks.length, 0, 0);
      }
    }
    expect(missesOf("No NaN, Infinity Or Blank")).toEqual([]);
  });

  afterAll(() => {
    const rows = [...tally.entries()].map(([identity, t]) => `${identity}: ${t.checks - t.misses.length} of ${t.checks} pass`);
    console.log(`Accounting reconciliation over ${CASES.length} cases\n${rows.join("\n")}`);
  });
});

/**
 * A value that does not apply to the product rather than one that is missing, shown as "-": the loss at the protection point of
 * a payoff with no Step, and the decay or leverage of one that loses nothing as the index falls, as the Protected Call and the PIP.
 */
function notApplicable(r: HedgingResult, where: string): boolean {
  const p = r.structure.payoff;
  if (p.protectionLoss == null && /protectionLoss|Loss At The Protection Point/.test(where)) return true;
  return p.leverage == null && /greeks\.leverage|Decay|Leverage/.test(where);
}
