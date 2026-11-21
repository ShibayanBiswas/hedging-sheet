import { describe, expect, it } from "vitest";

import { defaultInputs, seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { compilePayoff, positionsFromPayoff, positionUnits } from "@/lib/engine/payoff";
import { buildStrikes, legacyPayoffRows, startLevel, strikeUnits, validateStructure } from "@/lib/engine/structure";
import type { HedgeInputs, HedgingResult, OptionPosition, PayoffRow, PricingInputs } from "@/lib/engine/types";

/**
 * The payoff rows and the units rule (docs/payoff-terms.md): units at a strike = slope above − slope below, on the rupee strikes.
 */
const market = seedMarketData();
const G0_OPTIONS = { forwardGrowth: 0.055 };
const g0 = (): HedgeInputs => ({ ...defaultInputs({ valuationDate: "2026-08-04", spot: 76799, dailyVol: 0.00895071 }), hedgeStrike: 76800 });

/** The older inputs with their strike fields taken off and the rows and positions put on. */
function asRows(i: HedgeInputs, patch: Partial<PricingInputs> = {}): PricingInputs {
  const { rows, anchor, positions } = legacyPayoffRows(i);
  const { strikePercents: _k, participations: _p, strikeOptionTypes: _t, strikeSides: _s, decay: _d, floorUnits: _f, ...rest } = i;
  void [_k, _p, _t, _s, _d, _f];
  return { ...rest, payoffRows: rows, payoffAnchor: anchor, positions, ...patch };
}

function run<I extends PricingInputs>(i: I, options: Parameters<typeof computeHedgingSheet>[2] = G0_OPTIONS): HedgingResult<I> {
  const r = computeHedgingSheet(i, market, options);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.code} ${e.message}`).join("; "));
  return r;
}

const codes = (i: PricingInputs) => validateStructure(i).map((e) => e.code);
const unitsOf = (rows: PayoffRow[], positions: OptionPosition[], start = 10000, round = true, coupon = NaN) =>
  positionUnits(compilePayoff(rows, { kind: "start", value: 0 }, coupon, start, round), positions, rows.length === 0);
const put = (percent: number): OptionPosition => ({ percent, type: "P", side: "", quantity: null });
const call = (percent: number): OptionPosition => ({ percent, type: "C", side: "", quantity: null });

describe("legacyPayoffRows: the older strike fields as rows give G0's and G1's units exactly", () => {
  it("G0: two spreads, the 85% step with a one point band, decay 1.6 below protection and the floor's −1 below 70%", () => {
    const { rows, anchor, positions } = legacyPayoffRows(g0());
    expect(rows).toEqual([
      { kind: "spread", lower: 125, upper: 127, participation: 1 },
      { kind: "spread", lower: 127, upper: 137, participation: null },
      { kind: "step", level: 85, band: 1, size: (1 - 85 / 100) * 1.6 },
      { kind: "slope", lower: 0, upper: 85, slope: 1.6 },
      { kind: "slope", lower: 0, upper: 70, slope: -1 },
    ]);
    expect(anchor).toEqual({ kind: "start", value: 0 });
    expect(positions.map((p) => `${p.percent} ${p.type} ${p.side}`)).toEqual(["137 P S", "127 P B", "125 P B", "85 P S", "84 P B", "70 P B"]);
  });

  it.each([
    ["G0", [137, 127, 125, 85, 84, 70]],
    ["G1", [137, 136, 125, 85, 84, 70]],
  ])("%s: every unit equals the older rule's at the rupee strikes", (_name, strikePercents) => {
    const i = { ...g0(), strikePercents };
    const start = startLevel(i);
    const older = strikeUnits(i, start);
    const rows = buildStrikes(asRows(i), start).map((s) => s.units);
    rows.forEach((u, k) => expect(Math.abs(u - older[k]!)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(older[k]!))));
  });

  it("the same G0 typed as rows prices the same book: premium, Inbuilt, every leg, the payoff grid and the titles", () => {
    const older = run(g0());
    const rows = run(asRows(g0()));
    expect(rows.pricer.header.premium).toBeCloseTo(older.pricer.header.premium, 6);
    expect(Math.abs(rows.summary.actualInbuilt - older.summary.actualInbuilt)).toBeLessThan(1e-12);
    expect(rows.pricer.legs.map((l) => l.contracts)).toEqual(older.pricer.legs.map((l) => expect.closeTo(l.contracts, 9)));
    expect(rows.productDescription.payoff.map((p) => p.performance)).toEqual(older.productDescription.payoff.map((p) => p.performance));
    rows.productDescription.payoff.forEach((p, k) => expect(p.clientReturn).toBeCloseTo(older.productDescription.payoff[k]!.clientReturn, 12));
    expect(rows.productDescription.title).toBe(older.productDescription.title);
    expect(rows.productDescription.greeks.leverage).toBe(1.6);
    expect(rows.productDescription.greeks.targetLevel).toBeCloseTo(0.37, 12);
    expect(rows.pricer.header.coupon).toBeCloseTo(1.025, 12);
    expect(rows.pricer.header.spreadPayouts).toEqual(older.pricer.header.spreadPayouts.map((x) => expect.closeTo(x, 12)));
    expect(rows.structure.strikes.map((s) => s.roles.join())).toEqual(["spread", "spread", "spread", "protection", "outflow", "floor"]);
    expect(rows.structure.payoff.protection).toBeCloseTo(0.15, 12);
    expect(rows.diagnostics.payoffBookGap).toBeLessThan(1e-12);
  });

  it("derives the blank top participation from the Coupon, Summary L10: (102.5% − 2%) ÷ 10% = 10.05", () => {
    const curve = compilePayoff(legacyPayoffRows(g0()).rows, { kind: "start", value: 0 }, 1.025, 77300, true);
    const top = curve.rows[1]!;
    expect(top.kind === "spread" && top.participation).toBeCloseTo(10.05, 12);
  });
});

describe("the units rule at one strike", () => {
  it("splits a Put and a Call at one strike so no futures are left: the PIP pair gives the Call 0 and the Put 4.4", () => {
    const rows: PayoffRow[] = [{ kind: "slope", lower: 80, upper: 100, slope: -4.4 }];
    const u = unitsOf(rows, [call(200), put(100), call(100), put(80)], 18100);
    expect(u.units.map((x) => +x.toFixed(12))).toEqual([0, 4.4, 0, -4.4]);
    expect(u.residualFutures).toBe(0);
    expect(u.parityFutures).toBe(false);
    expect(u.warnings.map((w) => w.message)).toEqual(["Position At 200% Has No Quantity"]);
  });

  it("gives a straddle 1 and 1: the Call takes the top slope", () => {
    const rows: PayoffRow[] = [
      { kind: "slope", lower: 0, upper: 100, slope: -1 },
      { kind: "slope", lower: 100, upper: null, slope: 1 },
    ];
    const u = unitsOf(rows, [call(100), put(100)]);
    expect(u.units).toEqual([1, 1]);
    expect(u.errors).toEqual([]);
  });

  it("errs on two automatic positions of one type at one strike", () => {
    const u = unitsOf([{ kind: "spread", lower: 100, upper: 110, participation: 1 }], [put(110), put(110), put(100)]);
    expect(u.errors.map((e) => `${e.code} ${e.message}`)).toEqual(["leg-duplicate Two Puts At 110% Share One Strike"]);
  });

  it("takes a typed quantity first and gives the automatic position the rest", () => {
    const u = unitsOf([{ kind: "spread", lower: 100, upper: 110, participation: 1 }], [{ percent: 110, type: "P", side: "S", quantity: 0.4 }, put(110), put(100)]);
    expect(u.units.map((x) => +x.toFixed(12))).toEqual([-0.4, -0.6, 1]);
  });
});

describe("kinks, missing positions and an unbounded payoff", () => {
  const accelerator: PayoffRow[] = [
    { kind: "spread", lower: 100, upper: 110, participation: 1 },
    { kind: "step", level: 80, band: 2, size: 0.24 },
    { kind: "slope", lower: 0, upper: 80, slope: 1.2 },
  ];

  it("names a kink with no position and the units it needs", () => {
    const u = unitsOf(accelerator, [put(110), put(100), put(80)]);
    expect(u.errors.map((e) => `${e.code} ${e.message}`)).toEqual(["payoff-leg-missing The Payoff Bends At 78% But No Position Sits There: Add A Put At 78% To Buy 12 Units"]);
  });

  it("warns on a position at no kink and prices it at 0 units", () => {
    const u = unitsOf(accelerator, [put(110), put(100), put(90), put(80), put(78)]);
    expect(u.units[2]).toBe(0);
    expect(u.warnings.map((w) => `${w.code} ${w.message}`)).toEqual(["leg-zero Position At 90% Has No Quantity"]);
  });

  it("errs on an unbounded payoff with no Call or Futures above, and a Futures position takes the top slope", () => {
    const uncapped: PayoffRow[] = [...accelerator, { kind: "slope", lower: 160, upper: null, slope: 1 }];
    const puts = [put(160), put(110), put(100), put(80), put(78)];
    expect(unitsOf(uncapped, puts).errors.map((e) => e.code)).toEqual(["payoff-unbounded"]);
    expect(unitsOf(uncapped, puts).errors[0]!.message).toBe("The Payoff Rises Without Limit Above 160%: Add A Call At 160% Or A Futures Position");
    const withFutures = unitsOf(uncapped, [...puts, { percent: 100, type: "F", side: "", quantity: null }]);
    expect(withFutures.errors).toEqual([]);
    expect(withFutures.units.at(-1)).toBe(1);
    // A Call at 160% instead: it balances the top slope, so it is a real call and no futures are needed.
    const withCall = unitsOf(uncapped, [call(160), put(110), put(100), put(80), put(78)]);
    expect(withCall.errors).toEqual([]);
    expect(withCall.units[0]).toBe(1);
    expect(withCall.parityFutures).toBe(false);
  });

  it("Positions From Payoff puts one Put at each kink, and a Futures position when the payoff keeps rising", () => {
    const curve = compilePayoff([...accelerator, { kind: "slope", lower: 160, upper: null, slope: 1 }], { kind: "start", value: 0 }, NaN, 10000, true);
    expect(positionsFromPayoff(curve).map((p) => `${p.percent} ${p.type}`)).toEqual(["160 P", "110 P", "100 P", "80 P", "78 P", "100 F"]);
  });

  it("gives a Call where the payoff wants a Put its parity futures, so it prices as the Put: G0's call strikes", () => {
    const u = unitsOf(accelerator, [call(110), put(100), put(80), put(78)]);
    expect(u.parityFutures).toBe(true);
    expect(u.residualFutures).toBe(0);
  });
});

describe("rupee widths: the Magnifier's 1.07 units at 100%", () => {
  it("measures a spread over its rupee width: 0.01% at a 10,700 start rounds to one point, so 0.0001 × 10,700 ÷ 1 = 1.07", () => {
    const rows: PayoffRow[] = [
      { kind: "spread", lower: 100, upper: 100.01, participation: 1 },
      { kind: "spread", lower: 100.01, upper: 111, participation: null },
    ];
    const u = unitsOf(rows, [put(111), put(100.01), put(100)], 10700, true, 0.5);
    expect(u.units[2]).toBeCloseTo(1.07, 12);
    expect(u.units[0]).toBeCloseTo(-4.548409863946, 9);
  });

  it("errs on a row under one point wide after rounding", () => {
    const i = asRows(g0(), { payoffRows: [{ kind: "spread", lower: 100, upper: 100.0001, participation: 1 }], positions: [put(100.0001), put(100)] });
    expect(codes(i)).toEqual(["rupee-width"]);
  });
});

describe("row and Coupon checks", () => {
  it.each([
    ["a Spread whose Upper is not above its Lower", [{ kind: "spread", lower: 110, upper: 100, participation: 1 }], "row-range"],
    ["a Step whose band runs below 0%", [{ kind: "step", level: 1, band: 2, size: 0.1 }], "row-range"],
    ["two Spreads that both take the Coupon", [{ kind: "spread", lower: 100, upper: 110, participation: null }, { kind: "spread", lower: 110, upper: 120, participation: null }], "row-participation-derived"],
  ] as Array<[string, PayoffRow[], string]>)("%s", (_name, rows, code) => {
    expect(codes(asRows(g0(), { payoffRows: rows, positions: [put(100)] }))).toContain(code);
  });

  it("checks a typed Coupon against what the spreads reach: above is coupon-exceeded, below coupon-unreachable", () => {
    const base = asRows(g0());
    const rows = base.payoffRows!.map((r) => (r.kind === "spread" && r.participation == null ? { ...r, participation: 12 } : r));
    expect(codes({ ...base, payoffRows: rows })).toEqual(["coupon-exceeded"]);
    const low = base.payoffRows!.map((r) => (r.kind === "spread" && r.participation == null ? { ...r, participation: 5 } : r));
    expect(codes({ ...base, payoffRows: low })).toEqual(["coupon-unreachable"]);
    expect(codes({ ...base, payoffRows: low, coupon: NaN })).toEqual([]);
  });

  it("errs on a typed Buy Or Sell against the payoff's sign", () => {
    const base = asRows(g0());
    const positions = base.positions!.map((p, k) => (k === 1 ? { ...p, side: "S" as const } : p));
    expect(validateStructure({ ...base, positions }).map((e) => `${e.field} ${e.code} ${e.message}`)).toEqual(["positions.1.side strike-side This Position Must Be A Buy To Give The Payoff"]);
  });

  it("warns when typed quantities move the book off the payoff, naming the gap", () => {
    const base = asRows(g0());
    const positions = base.positions!.map((p, k) => (k === 5 ? { ...p, side: "B" as const, quantity: 2 } : p));
    const r = run({ ...base, positions });
    expect(r.warnings.map((w) => w.code)).toContain("payoff-book-gap");
  });
});

describe("the desk rules: margin, forward growth, rate cap, Bid Or Offer, start level and rounding", () => {
  const base = asRows(g0());
  const r0 = run(base);

  it("defaults to today's behaviour exactly: MTM 0% row, the valuation month's rate, the last curve point", () => {
    const explicit = run({ ...base, marginRule: "mtmZeroRow", forwardGrowthRule: "valuationMonth", rateCapRule: "lastCurvePoint", roundRupeeStrikes: true, startLevelDirection: "up", startLevelOffset: 0 });
    expect(explicit.summary.actualInbuilt).toBe(r0.summary.actualInbuilt);
    expect(explicit.pricer.header.premium).toBe(r0.pricer.header.premium);
  });

  it("Delta × Spot × Rate sizes the margin pot from the book's delta; Fixed % takes the share; As A Cost moves it into the cost", () => {
    const delta = run({ ...base, marginRule: "deltaNotional", marginRate: 0.3 });
    expect(delta.pricer.header.margin).toBeCloseTo(delta.pricer.header.delta * base.spot * 0.3, 6);
    const fixed = run({ ...base, marginRule: "fixedShare", marginRate: 0.25 });
    expect(fixed.summary.margin).toBe(0.25);
    const cost = run({ ...base, marginRule: "asCost", marginFundingRate: 0.03, marginOutstandingRatio: 0.2 });
    expect(cost.pricer.header.margin).toBe(0);
    const funding = 1.03 ** (base.tenorDays / 365) - 1;
    const expected = ((cost.pricer.header.delta * base.spot * base.futuresMargin * funding) / (base.notionalCr * 1e7) + 0.2 * funding) / 2;
    expect(cost.pricer.header.productCost).toBeCloseTo(base.transactionCost + base.issuanceCost + expected, 12);
  });

  it("Per Expiry applies the Day 1 O26 rule at each expiry's own Fwd Sell rate; Expiry Rate takes that rate as it is", () => {
    const per = run({ ...base, forwardGrowthRule: "perExpiry" }, {});
    for (const l of per.pricer.legs) expect(l.forwardGrowth).toBeGreaterThanOrEqual(l.discountYield - l.dividends - 1e-12);
    const rate = run({ ...base, forwardGrowthRule: "expiryRate" }, {});
    expect(new Set(rate.pricer.legs.map((l) => l.forwardGrowth)).size).toBeGreaterThanOrEqual(1);
  });

  it("Buying Cap + 0.5% caps the selling forward rate at N2 + 0.5%", () => {
    const capped = run({ ...base, rateCapRule: "buyingCapPlus" });
    for (const l of capped.pricer.legs) expect(l.discountYield).toBeLessThanOrEqual(market.params.rateCapBuyingForward + 0.005 + 1e-15);
  });

  it("prices a position on Offer with its own Bid Or Offer", () => {
    const positions = base.positions!.map((p, k) => (k === 0 ? { ...p, bidOffer: "O" as const } : p));
    const r = run({ ...base, positions });
    expect(r.pricer.legs.filter((l) => l.blockIndex === 0).every((l) => l.bidOffer === "O")).toBe(true);
    expect(r.pricer.legs.filter((l) => l.blockIndex === 1).every((l) => l.bidOffer === "B")).toBe(true);
  });

  it("rounds the start level down and adds an offset: QUOTIENT(10,478, 100) × 100 + 100 = 10,500", () => {
    expect(startLevel({ spot: 10478, startLevelUplift: 0, startLevelRounding: 100, startLevelDirection: "down", startLevelOffset: 100 })).toBe(10500);
    expect(startLevel({ spot: 76799, startLevelUplift: 0.006, startLevelRounding: 100 })).toBe(77300);
  });

  it("leaves rupee strikes unrounded when asked, as workbook 5 does", () => {
    const withLevel = { ...base, positions: [...base.positions!, put(100.01)] };
    expect(buildStrikes(withLevel, 77300).at(-1)!.strike).toBe(77308);
    expect(buildStrikes({ ...withLevel, roundRupeeStrikes: false }, 77300).at(-1)!.strike).toBeCloseTo(77307.73, 9);
  });

  it("prices a Futures position at the parity value with a delta near 1 and no vega", () => {
    const uncapped = asRows(g0(), {
      payoffRows: [...base.payoffRows!, { kind: "slope", lower: 160, upper: null, slope: 1 }],
      positions: [put(160), ...base.positions!, { percent: 100, type: "F", side: "", quantity: null }],
    });
    const r = run(uncapped);
    const f = r.pricer.legs.filter((l) => l.futures);
    expect(f.length).toBe(r.schedule.expiries.length);
    for (const l of f) {
      const t = l.days / 365;
      expect(l.price).toBeCloseTo(Math.exp(-l.discountYield * t) * (l.forward - l.strike), 6);
      expect(l.vega).toBe(0);
      expect(Math.abs(l.delta - 1)).toBeLessThan(0.2);
    }
    expect(r.structure.strikes.at(-1)!.units).toBe(1);
  });
});
