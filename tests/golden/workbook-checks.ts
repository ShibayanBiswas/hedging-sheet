import { describe, expect, it } from "vitest";

import { clientReturn } from "@/lib/engine/structure";
import type { HedgingResult } from "@/lib/engine/types";

import { legsOf, payoutFor, price, workbookInputs, workbookMarket, type Column, type Leg, type Product, type ProductSetup, type Workbook } from "./workbooks";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

/** Within the relative tolerance, or the absolute one for values near zero. */
export function near(actual: number, expected: number, relative: number, absolute = 0): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= absolute || rel(actual, expected) <= relative;
}

/**
 * Level 1, structure: rupee strikes exact, units per position against the workbook's to 1e-12, sides and types, the cash part
 * A − 1 against Pricer C, no futures left over, and the book on the payoff.
 */
export function checkStructure(r: HedgingResult, p: Product): void {
  expect(r.structure.startLevel).toBe(p.start);
  const misses: string[] = [];
  p.legs.forEach((l, i) => {
    const slot = r.structure.strikes[i]!;
    // Workbook 5 does not round: its strikes are start × % ÷ 100, to the float.
    if (Math.abs(slot.strike - l.columns[0]!.strike) > 1e-9) misses.push(`${l.pct}% strike ${slot.strike} vs ${l.columns[0]!.strike}`);
    const want = l.units ?? 0;
    if (!(Math.abs(slot.units - want) <= 1e-12 * Math.max(1, Math.abs(want)))) misses.push(`${l.pct}% ${l.type} units ${slot.units} vs ${want}`);
    if (l.side !== "-" && slot.side !== (l.side === "Sell" ? "S" : "B")) misses.push(`${l.pct}% side ${slot.side} vs ${l.side}`);
    if (slot.optionType !== l.type) misses.push(`${l.pct}% type ${slot.optionType} vs ${l.type}`);
    if (slot.parityFutures) misses.push(`${l.pct}% carries a futures leg; the workbook's calls are real calls`);
  });
  expect(misses).toEqual([]);
  const payoff = r.structure.payoff;
  expect(Math.abs(payoff.cashPart - p.decomposition.pricer_total_coupon_C)).toBeLessThan(1e-12);
  expect(Math.abs(payoff.residualFutures)).toBeLessThan(1e-12);
  expect(r.diagnostics.payoffBookGap).toBeLessThan(1e-12);
}

/** The Product Description grid: the engine's client return at each saved performance, except those named and why. */
export function checkGrid(r: HedgingResult, w: Workbook, skip: (performance: number) => boolean = () => false): number {
  let n = 0;
  const misses: string[] = [];
  for (const pt of w.productDescription!.grid.points) {
    if (skip(pt.performance)) continue;
    n++;
    const got = clientReturn(r.inputs, pt.performance);
    if (!(Math.abs(got - pt.saved) <= 1e-12)) misses.push(`${pt.performance}: ${got} vs ${pt.saved}`);
  }
  expect(misses).toEqual([]);
  return n;
}

/** A column whose price the workbook typed over Black's, such as workbook 5's floor puts at 5. */
export const typedPrice = (c: Column) => (c.typed ?? []).includes("price");

/**
 * Level 2, pricing per column: rupee strike, spot, curve brackets, forward growth, discount yield, dividends, volatility and bump
 * to 1e-9; forward, price and Greeks as G0's golden test (delta 1e-6 relative, price and bumped Greeks 1e-6 relative or 1e-4).
 * The workbook keeps one half of the grid with its own divisor (/3 per expiry column, or none), so contracts and option values
 * compare as totals per position: the workbook's columns summed against the engine's two halves.
 */
export function checkColumns(r: HedgingResult, p: Product): number {
  const misses: string[] = [];
  let compared = 0;
  p.legs.forEach((l, i) => {
    const legs = legsOf(r, i);
    let wbContracts = 0;
    let wbValue = 0;
    let anyTyped = false;
    for (const c of l.columns) {
      const leg = legs.find((x) => x.maturity === c.maturity);
      if (!leg) {
        misses.push(`${l.pct}% ${c.col}: no engine leg at ${c.maturity}`);
        continue;
      }
      wbContracts += c.contracts ?? 0;
      wbValue += c.optionValue ?? 0;
      const tag = `${l.pct}% ${l.type} ${c.col} ${c.maturity}`;
      const abs = (name: string, a: number | null, b: number, tol = 1e-9) => {
        compared++;
        if (!(a != null && Math.abs(a - b) <= tol)) misses.push(`${tag} ${name}: engine ${a}, workbook ${b}`);
      };
      abs("strike", leg.strike, c.strike);
      abs("spot", leg.spot, c.spot);
      abs("upper forward", leg.upperForward, c.upperForward);
      abs("lower forward", leg.lowerForward, c.lowerForward);
      abs("forward growth", leg.forwardGrowth, c.growth);
      abs("discount yield", leg.discountYield, c.discount);
      abs("dividends", leg.dividends, c.dividends);
      abs("volatility", leg.volatility, c.vol);
      abs("vol bump", leg.volBump, c.bump);
      compared++;
      if (leg.bidOffer !== c.bo) misses.push(`${tag} bid or offer: engine ${leg.bidOffer}, workbook ${c.bo}`);
      compared++;
      if (!near(leg.forward, c.forward, 1e-9, 1e-6)) misses.push(`${tag} forward: engine ${leg.forward}, workbook ${c.forward}`);
      if (typedPrice(c)) {
        anyTyped = true;
        continue;
      }
      compared++;
      if (!near(leg.price, c.price, 1e-6, 1e-4)) misses.push(`${tag} price: engine ${leg.price}, workbook ${c.price}`);
      compared++;
      if (!near(leg.delta, c.delta, 1e-6, 1e-9)) misses.push(`${tag} delta: engine ${leg.delta}, workbook ${c.delta}`);
      for (const [name, a, b] of [
        ["gamma", leg.gamma, c.gamma],
        ["theta", leg.theta, c.theta],
        ["vega", leg.vega, c.vega],
        ["rho", leg.rho, c.rho],
      ] as const) {
        compared++;
        if (!near(a, b, 1e-6, 1e-4)) misses.push(`${tag} ${name}: engine ${a}, workbook ${b}`);
      }
    }
    const halves = r.pricer.halves;
    const engineContracts = halves * legs.reduce((a, x) => a + x.contracts, 0);
    const engineValue = halves * legs.reduce((a, x) => a + x.optionValue + x.futuresAdjustment, 0);
    const engineDelta = halves * legs.reduce((a, x) => a + x.deltaContracts, 0);
    const wbDelta = l.columns.reduce((a, c) => a + (c.deltaContracts ?? 0), 0);
    compared += 2;
    if (!near(engineContracts, wbContracts, 1e-12, 1e-9)) misses.push(`${l.pct}% contracts: engine ${engineContracts}, workbook ${wbContracts}`);
    // A deep put's delta is the difference of two prices near zero, so it compares to 1e-4 absolute, as G0's bumped Greeks do.
    if (!near(engineDelta, wbDelta, 1e-6, 1e-4)) misses.push(`${l.pct}% delta contracts: engine ${engineDelta}, workbook ${wbDelta}`);
    if (!anyTyped) {
      compared++;
      if (!near(engineValue, wbValue, 1e-6, 1e-3)) misses.push(`${l.pct}% option value: engine ${engineValue}, workbook ${wbValue}`);
    }
  });
  expect(misses).toEqual([]);
  return compared;
}

/** The premium with each typed workbook price fed in place of Black's: the engine's legs, those columns swapped for the saved values. */
export function premiumWithTypedPrices(r: HedgingResult, p: Product): number {
  let k = r.pricer.header.premium;
  p.legs.forEach((l, i) => {
    if (!l.columns.some(typedPrice)) return;
    k -= r.pricer.halves * legsOf(r, i).reduce((a, x) => a + x.optionValue + x.futuresAdjustment, 0);
    k += l.columns.reduce((a, c) => a + (c.optionValue ?? 0), 0);
  });
  return k;
}

/** Macro2's goal seek on the pots, P = C by changing H, from the engine's cost, margin and a premium. */
function solveInbuilt(r: HedgingResult, premium: number, target: number): number {
  const x = r.pricer.header;
  const years = x.tenorDays / 365;
  const grown = premium * (1 + x.premiumRate) ** years + x.margin * (1 + r.inputs.marginGrowthRate) ** years;
  return x.mobilisation - x.transactionCostInr - x.margin + (grown - x.mobilisation * (1 + target)) / (1 + x.nbfcRate) ** years;
}

export type GoldenOptions = {
  /** A note for each typed or stale value the test leaves out, named in the report. */
  pd?: { skip?: (performance: number) => boolean; expectRows: number };
  /** The saved Inbuilt is stale: the goal seek was not re-run after the terms changed. Compare with the re-solved value. */
  staleGoalSeek?: boolean;
};

/**
 * Levels 1 to 3 for one workbook product: structure, every column, and the pots fed with the saved Inbuilt then solved.
 * Pots, fed (1e-9 relative): Pricer I, J, K, O, P, U and the margin pot V from the saved H. Solved (1e-9): the engine's Inbuilt
 * against the saved F where the macro converged, else against the Inbuilt that solves P = C from the saved pots.
 */
export function goldenProduct(w: Workbook, p: Product, setup: ProductSetup, opts: GoldenOptions = {}) {
  const market = workbookMarket(w);
  const r = price(workbookInputs(w, p, setup), market);
  const saved = (k: string) => Number(p.pots[k]);
  const typed = p.legs.some((l) => l.columns.some(typedPrice));

  describe(`${p.name}, Pricer row ${p.row}`, () => {
    it("level 1: start level, rupee strikes, units, sides, the cash part A − 1 = Pricer C, no futures left, the book on the payoff", () => {
      checkStructure(r, p);
      expect(r.diagnostics.goalSeekResidual).toBeLessThan(1e-9);
      if (opts.pd) expect(checkGrid(r, w, opts.pd.skip)).toBe(opts.pd.expectRows);
    });

    it("level 2: every column's forward growth, discount, dividends, volatility, price and Greeks, and each position's contracts", () => {
      expect(checkColumns(r, p)).toBeGreaterThan(p.legs.length * 10);
    });

    it("level 3: the pots fed with the saved Inbuilt give Pricer I, J, K, O, P, U and V", () => {
      const x = r.pricer.header;
      const h = saved("H");
      const k = premiumWithTypedPrices(r, p);
      const misses: string[] = [];
      const check = (name: string, got: number, want: number, tol = 1e-9) => {
        if (!near(got, want, tol, 1e-6)) misses.push(`${name}: engine ${got}, workbook ${want}`);
      };
      check("E mobilisation", x.mobilisation, saved("E"));
      check("G product cost", x.productCost, saved("G"));
      check("I transaction cost", x.transactionCostInr, saved("I"));
      check("K premium", k, saved("K"), typed ? 1e-9 : 1e-9);
      check("Q delta", x.delta, saved("Q"), 1e-9);
      const marginPot = /V\d+\*\(\(1\+/.test(p.potsFormulas.O ?? "");
      if (marginPot) check("V margin", x.margin, saved("V"));
      const o = payoutFor(r, h, { premium: k, margin: marginPot ? x.margin : 0 });
      check("O payout", o, saved("O"));
      const pp = o / x.mobilisation - 1;
      check("P achieved coupon", pp, saved("P"));
      check("J net mobilisation", x.mobilisation - h - x.transactionCostInr - (marginPot ? x.margin : 0), saved("J"));
      // Workbook 5's column U is the Rep IB; its IRR is column Y.
      const irrColumn = /365\/N/.test(p.potsFormulas.U ?? "") ? "U" : "Y";
      check(`${irrColumn} IRR`, (1 + pp) ** (365 / x.tenorDays) - 1, Number(p.pots[irrColumn] ?? NaN));
      expect(misses).toEqual([]);
    });

    it(opts.staleGoalSeek ? "level 3: the goal seek re-solved from the saved pots, the saved Inbuilt being stale" : "level 3: the goal seek gives the saved Inbuilt", () => {
      const target = Number(p.pots.C);
      const gs = p.goalSeek!;
      const want = opts.staleGoalSeek ? gs.IB_resolved : saved("F");
      // The engine's own solve, on its own premium: exact where the workbook's prices are Black's.
      expect(Math.abs(r.pricer.header.achievedCoupon - target)).toBeLessThan(1e-9);
      if (!typed) expect(Math.abs(r.summary.actualInbuilt - want)).toBeLessThan(1e-9);
      // With the workbook's typed prices fed: the same solve on the premium the workbook holds.
      const h = solveInbuilt(r, premiumWithTypedPrices(r, p), target);
      expect(Math.abs(h / r.pricer.header.mobilisation - want)).toBeLessThan(1e-9);
      if (opts.staleGoalSeek) expect(Math.abs(saved("F") - want)).toBeGreaterThan(1e-6);
    });
  });
  return r;
}

type Saved = { value: unknown };
const cell = (w: Workbook, k: string) => Number((w.day1![k] as Saved).value);

/**
 * Level 4, Day 1 Vega Hedge: the fair block's first row, the −50% move (N26 volatility, O26 growth, P26 discount, R26 dividends
 * at the shocked spot), its 0% row (H36:J36 price, delta and vega) and K26, the quantity: the Summary's book vega fed, over the
 * engine's hedge vega J36.
 */
export function checkDayOne(r: HedgingResult, w: Workbook, savedVegaCr: number): void {
  const first = r.dayOneVegaHedge.fair.find((x) => x.move === -0.5)!;
  const zero = r.dayOneVegaHedge.fair.find((x) => x.move === 0)!;
  const misses: string[] = [];
  const check = (name: string, got: number, want: number, relative: number, absolute: number) => {
    if (!near(got, want, relative, absolute)) misses.push(`${name}: engine ${got}, workbook ${want}`);
  };
  check("N26 volatility", first.volatility, cell(w, "N26"), 0, 1e-9);
  check("O26 forward growth", first.forwardGrowth, cell(w, "O26"), 0, 1e-9);
  check("P26 discount", first.discountYield, cell(w, "P26"), 0, 1e-9);
  check("R26 dividends", first.dividends, cell(w, "R26"), 0, 1e-9);
  check("H36 price", zero.price, cell(w, "H36"), 1e-6, 1e-4);
  check("I36 delta", zero.delta, cell(w, "I36"), 1e-6, 1e-9);
  check("J36 vega", zero.vega, cell(w, "J36"), 1e-6, 1e-4);
  // Day1 K26 = Summary vega × 1e7 ÷ J36, the Summary's vega being −(book vega) ÷ 1e7.
  check("K26 quantity", (savedVegaCr * 1e7) / zero.vega, cell(w, "K26"), 1e-6, 1e-6);
  expect(misses).toEqual([]);
}
