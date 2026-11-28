import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { MAX_POSITIONS } from "@/lib/engine/payoff";
import { buildStrikes, clientReturn, payoffBookGap, payoffLevels, validateStructure } from "@/lib/engine/structure";
import type { CustomLeg, HedgingResult, OptionPosition, PricingInputs } from "@/lib/engine/types";

import { fixtureInputs, priced } from "./helpers/fixture";

/**
 * What was the Custom Option Book: empty Payoff Terms, every position's quantity typed. The positions are then the payoff, every
 * call is a real call and the pots return the notional. The older inputs' bookMode "custom" converts to the same.
 */
const market = seedMarketData();
const HALVES = 2;

const pos = (percent: number, type: OptionPosition["type"], side: "B" | "S", quantity = 1): OptionPosition => ({ percent, type, side, quantity });

/** Strategies around the start level with 5% wings and quantity 1, highest level first: test books, not templates in the app. */
const BOOKS = {
  "long-call": [pos(100, "C", "B")],
  "long-put": [pos(100, "P", "B")],
  "bull-call-spread": [pos(105, "C", "S"), pos(100, "C", "B")],
  "bear-call-spread": [pos(105, "C", "B"), pos(100, "C", "S")],
  "bull-put-spread": [pos(100, "P", "S"), pos(95, "P", "B")],
  "bear-put-spread": [pos(100, "P", "B"), pos(95, "P", "S")],
  "long-straddle": [pos(100, "C", "B"), pos(100, "P", "B")],
  "short-straddle": [pos(100, "C", "S"), pos(100, "P", "S")],
  "long-strangle": [pos(105, "C", "B"), pos(95, "P", "B")],
  "short-strangle": [pos(105, "C", "S"), pos(95, "P", "S")],
  "iron-condor": [pos(110, "C", "B"), pos(105, "C", "S"), pos(95, "P", "S"), pos(90, "P", "B")],
  "iron-butterfly": [pos(105, "C", "B"), pos(100, "C", "S"), pos(100, "P", "S"), pos(95, "P", "B")],
  "call-butterfly": [pos(105, "C", "B"), pos(100, "C", "S", 2), pos(95, "C", "B")],
  "put-butterfly": [pos(105, "P", "B"), pos(100, "P", "S", 2), pos(95, "P", "B")],
  "call-ratio-spread": [pos(105, "C", "S", 2), pos(100, "C", "B")],
} satisfies Record<string, OptionPosition[]>;
type BookId = keyof typeof BOOKS;

function book(positions: OptionPosition[], extra: Partial<PricingInputs> = {}): PricingInputs {
  const { strikePercents: _k, participations: _p, strikeOptionTypes: _t, strikeSides: _s, decay: _d, floorUnits: _f, ...rest } = fixtureInputs();
  void [_k, _p, _t, _s, _d, _f];
  return { ...rest, coupon: NaN, payoffRows: [], positions, ...extra };
}

function run(positions: OptionPosition[], extra: Partial<PricingInputs> = {}): HedgingResult {
  const r = computeHedgingSheet(book(positions, extra), market);
  if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
  return r;
}

/** The book's own payoff per unit of notional: each position's typed units times its put or call payoff, at its typed level. */
function bookPayoff(positions: OptionPosition[], performance: number): number {
  const s = 1 + performance;
  return positions.reduce((acc, p) => {
    const k = p.percent / 100;
    const u = (p.side === "S" ? -1 : 1) * (p.quantity ?? 0);
    return acc + u * (p.type === "C" ? Math.max(s - k, 0) : Math.max(k - s, 0));
  }, 0);
}

/** The book's payoff at each move, per unit of notional. */
const EXPECTED: Record<BookId, Array<[number, number]>> = {
  "long-call": [[-0.1, 0], [0, 0], [0.1, 0.1], [0.3, 0.3]],
  "long-put": [[-0.3, 0.3], [-0.1, 0.1], [0, 0], [0.1, 0]],
  "bull-call-spread": [[-0.1, 0], [0, 0], [0.025, 0.025], [0.05, 0.05], [0.2, 0.05]],
  "bear-call-spread": [[-0.1, 0], [0, 0], [0.025, -0.025], [0.05, -0.05], [0.2, -0.05]],
  "bull-put-spread": [[-0.2, -0.05], [-0.05, -0.05], [-0.025, -0.025], [0, 0], [0.1, 0]],
  "bear-put-spread": [[-0.2, 0.05], [-0.05, 0.05], [-0.025, 0.025], [0, 0], [0.1, 0]],
  "long-straddle": [[-0.1, 0.1], [0, 0], [0.1, 0.1]],
  "short-straddle": [[-0.1, -0.1], [0, 0], [0.1, -0.1]],
  "long-strangle": [[-0.1, 0.05], [-0.03, 0], [0, 0], [0.03, 0], [0.1, 0.05]],
  "short-strangle": [[-0.1, -0.05], [0, 0], [0.1, -0.05]],
  "iron-condor": [[-0.3, -0.05], [-0.1, -0.05], [-0.075, -0.025], [0, 0], [0.075, -0.025], [0.1, -0.05], [0.4, -0.05]],
  "iron-butterfly": [[-0.2, -0.05], [-0.05, -0.05], [-0.025, -0.025], [0, 0], [0.025, -0.025], [0.05, -0.05], [0.2, -0.05]],
  "call-butterfly": [[-0.1, 0], [-0.05, 0], [-0.025, 0.025], [0, 0.05], [0.025, 0.025], [0.05, 0], [0.2, 0]],
  "put-butterfly": [[-0.2, 0], [-0.05, 0], [-0.025, 0.025], [0, 0.05], [0.025, 0.025], [0.05, 0], [0.2, 0]],
  "call-ratio-spread": [[-0.1, 0], [0, 0], [0.05, 0.05], [0.1, 0], [0.2, -0.1]],
};
const ids = Object.keys(BOOKS) as BookId[];

describe("Option positions with no payoff rows: the positions are the payoff", () => {
  it.each(ids)("%s pays its own payoff at the key levels, in the table and in the formula", (id) => {
    const r = run(BOOKS[id]);
    for (const [move, payoff] of EXPECTED[id]) {
      expect(clientReturn(r.inputs, move), `${id} at ${move}`).toBeCloseTo(payoff, 12);
      expect(bookPayoff(BOOKS[id], move), `${id} at ${move}`).toBeCloseTo(payoff, 12);
    }
    for (const row of r.productDescription.payoff) {
      expect(row.clientReturn).toBeCloseTo(bookPayoff(BOOKS[id], row.performance), 12);
      expect(row.maturityValueCr).toBeCloseTo(r.inputs.notionalCr * (1 + row.clientReturn), 9);
    }
  });

  it.each(ids)("%s: the payoff is what the priced legs pay at expiry", (id) => {
    const r = run(BOOKS[id]);
    const start = r.structure.startLevel;
    const notional = r.inputs.notionalCr * 1e7;
    for (const row of r.productDescription.payoff) {
      const s = start * (1 + row.performance);
      const paid = r.pricer.legs.reduce((acc, l) => acc + HALVES * l.contracts * (l.optionType === "C" ? Math.max(s - l.strike, 0) : Math.max(l.strike - s, 0)), 0);
      // The legs strike at the rounded rupee level, the payoff at the typed Level %: under a point apart.
      expect(Math.abs(paid / notional - row.clientReturn), `${id} at ${row.performance}`).toBeLessThan(1e-4);
    }
    expect(r.diagnostics.payoffBookGap).toBe(0);
    expect(r.structure.payoff.bookOnly).toBe(true);
    expect(r.structure.payoff.cashPart).toBe(0);
  });
});

describe("Positions, units and contracts", () => {
  const r = run(BOOKS["iron-condor"]);
  const start = r.structure.startLevel;
  const nLive = r.schedule.expiries.length;

  it("builds one strike slot per position, at the rupee level, with Sell as negative units, each a real call or put", () => {
    expect(r.structure.strikes.map((s) => `${s.percent} ${s.optionType} ${s.side} ${s.units}`)).toEqual(["110 C B 1", "105 C S -1", "95 P S -1", "90 P B 1"]);
    expect(r.structure.strikes.map((s) => s.strike)).toEqual([110, 105, 95, 90].map((p) => Math.round((start * p) / 100)));
    expect(r.structure.strikes.every((s) => s.roles.join() === "leg" && !s.parityFutures && s.overridden)).toBe(true);
  });

  it("prices every position across every expiry, the contracts signed by the side: units × notional ÷ start ÷ (2 × expiries)", () => {
    expect(r.pricer.legs).toHaveLength(4 * nLive);
    for (const l of r.pricer.legs) {
      const slot = r.structure.strikes[l.blockIndex]!;
      expect(l.optionType).toBe(slot.optionType);
      expect(l.contracts).toBeCloseTo((slot.units * r.inputs.notionalCr * 1e7) / start / (HALVES * nLive), 9);
      expect(l.action).toBe(slot.side === "S" ? "Sell" : "Buy");
      expect(l.futuresAdjustment === 0).toBe(true);
    }
    expect(r.pricer.header.futuresAdjustment).toBe(0);
    expect(r.summary.legs.map((l) => Math.sign(l.quantityLakh))).toEqual([1, -1, -1, 1]);
  });

  it("allows any order and a repeated level: a straddle has the put and the call at 100%", () => {
    const s = run(BOOKS["long-straddle"]);
    expect(s.structure.strikes.map((x) => x.strike)).toEqual([start, start]);
    expect(s.pricer.legs.filter((l) => l.blockIndex === 0).every((l) => l.optionType === "C")).toBe(true);
    expect(s.pricer.legs.filter((l) => l.blockIndex === 1).every((l) => l.optionType === "P")).toBe(true);
    const shuffled = run([...BOOKS["iron-condor"]].reverse());
    expect(shuffled.pricer.header.premium).toBeCloseTo(r.pricer.header.premium, 6);
  });

  it("sets the payoff levels at every position, zero and every 5% from -50% to +50%", () => {
    const levels = payoffLevels(r.inputs, r.structure.strikes);
    const grid = Array.from({ length: 21 }, (_, j) => Math.round((0.5 - j * 0.05) * 1e6) / 1e6);
    expect(levels).toEqual([...grid].sort((a, b) => b - a));
    expect(r.productDescription.payoff.map((p) => p.performance)).toEqual(levels);
    const deep = run([pos(30, "P", "B"), pos(172.5, "C", "B")]);
    const deepLevels = deep.productDescription.payoff.map((p) => p.performance);
    expect(deepLevels[0]).toBeCloseTo(0.8, 9);
    expect(deepLevels).toContain(0.725);
    expect(deepLevels).toContain(-0.7);
    expect(deepLevels.at(-1)).toBeCloseTo(-0.8, 9);
  });

  it("warns on a position with no quantity typed: with no payoff rows nothing sets it", () => {
    const r2 = run([pos(100, "P", "B"), { percent: 95, type: "P", side: "", quantity: null }]);
    expect(r2.warnings.map((w) => `${w.code} ${w.message}`)).toContain("leg-zero Position At 95% Has No Quantity");
    expect(r2.structure.strikes[1]!.units).toBe(0);
  });
});

describe("a call with no payoff rows is a real call", () => {
  // The product book with every strike a call, then the same strikes and units typed as call positions.
  const product = priced({ strikeOptionTypes: ["C", "C", "C", "C", "C", "C"] });
  const positions = product.structure.strikes.map((s) => pos(s.percent, "C", s.units < 0 ? "S" : "B", Math.abs(s.units)));
  const r = run(positions);

  it("prices each position as the call itself: same price, contracts and volatility as the product's call strike", () => {
    expect(r.pricer.legs).toHaveLength(product.pricer.legs.length);
    r.pricer.legs.forEach((l, k) => {
      const p = product.pricer.legs[k]!;
      expect(l.strike).toBe(p.strike);
      expect(l.optionType).toBe("C");
      expect(l.price).toBeCloseTo(p.price, 9);
      expect(l.contracts).toBeCloseTo(p.contracts, 9);
      expect(l.volatility).toBe(p.volatility);
    });
  });

  it("differs from the product's call strike by exactly its futures leg: premium and delta by put-call parity", () => {
    expect(product.pricer.header.futuresAdjustment).not.toBe(0);
    expect(r.pricer.header.premium - product.pricer.header.premium).toBeCloseTo(-product.pricer.header.futuresAdjustment, 4);
    r.pricer.legs.forEach((l, k) => {
      const p = product.pricer.legs[k]!;
      const t = l.days / 365;
      // The product leg carries the put's Greeks; the real call the call's. Delta differs by the forward's, vega and gamma not at all.
      expect(Math.abs(l.delta - p.delta - Math.exp((l.forwardGrowth - l.discountYield) * t))).toBeLessThan(1e-3);
      expect(Math.abs(l.vega - p.vega)).toBeLessThan(1e-6);
      expect(Math.abs(l.gamma - p.gamma)).toBeLessThan(1e-6);
      expect(l.optionValue).toBeCloseTo(-l.contracts * l.price, 6);
      expect(l.futuresAdjustment === 0).toBe(true);
    });
  });

  it("leaves the older strike fields' pricing as it was, whatever legs sit in the inputs", () => {
    const legs: CustomLeg[] = positions.map((p) => ({ percent: p.percent, optionType: "C", side: p.side as "B" | "S", quantity: p.quantity! }));
    const withLegs = computeHedgingSheet({ ...fixtureInputs({ strikeOptionTypes: ["C", "C", "C", "C", "C", "C"] }), bookMode: "product", customLegs: legs }, market);
    if (!withLegs.ok) throw new Error("did not price");
    const strip = (x: HedgingResult) => ({ ...x, inputs: null, diagnostics: { ...x.diagnostics, timings: {} } });
    expect(strip(withLegs)).toEqual(strip(product));
  });
});

describe("the older Custom Option Book converts to positions with typed quantities", () => {
  const legs: CustomLeg[] = [
    { percent: 110, optionType: "C", side: "B", quantity: 1 },
    { percent: 105, optionType: "C", side: "S", quantity: 1 },
    { percent: 95, optionType: "P", side: "S", quantity: 1 },
    { percent: 90, optionType: "P", side: "B", quantity: 1 },
  ];
  it("prices the same book either way", () => {
    const older = computeHedgingSheet({ ...fixtureInputs(), bookMode: "custom", customLegs: legs }, market);
    const unified = run(BOOKS["iron-condor"]);
    if (!older.ok) throw new Error("did not price");
    expect(older.pricer.header.premium).toBe(unified.pricer.header.premium);
    expect(older.summary.actualInbuilt).toBe(unified.summary.actualInbuilt);
    expect(older.structure.payoff.bookOnly).toBe(true);
  });
});

describe("Option positions with no payoff rows: strategy sanity", () => {
  const h = (id: BookId) => run(BOOKS[id]).pricer.header;

  it("a long straddle has positive gamma and vega; a short straddle the same with the sign flipped", () => {
    const long = h("long-straddle");
    const short = h("short-straddle");
    expect(long.gamma).toBeGreaterThan(0);
    expect(long.vega).toBeGreaterThan(0);
    expect(short.gamma).toBeLessThan(0);
    expect(short.vega).toBeLessThan(0);
    expect(short.vega).toBeCloseTo(-long.vega, 6);
    expect(short.premium).toBeCloseTo(-long.premium, 6);
    expect(long.premium).toBeLessThan(0);
  });

  it("bull spreads have positive delta and bear spreads negative", () => {
    expect(h("bull-call-spread").delta).toBeGreaterThan(0);
    expect(h("bull-put-spread").delta).toBeGreaterThan(0);
    expect(h("bear-call-spread").delta).toBeLessThan(0);
    expect(h("bear-put-spread").delta).toBeLessThan(0);
  });

  it("credit strategies take premium in and debit strategies pay it", () => {
    for (const id of ["bull-put-spread", "bear-call-spread", "short-straddle", "short-strangle", "iron-condor", "iron-butterfly"] as const) expect(h(id).premium, id).toBeGreaterThan(0);
    for (const id of ["bull-call-spread", "bear-put-spread", "long-straddle", "long-strangle", "call-butterfly", "put-butterfly"] as const) expect(h(id).premium, id).toBeLessThan(0);
  });

  it("the vega hedge, margin grid and Summary come from the same positions", () => {
    const r = run(BOOKS["long-straddle"]);
    // A long vega book sells the hedge options: Day 1 K26 = −book vega ÷ hedge vega.
    expect(r.dayOneVegaHedge.quantity).toBeLessThan(0);
    expect(r.dayOneVegaHedge.quantity * r.dayOneVegaHedge.fair.find((x) => x.move === 0)!.vega).toBeCloseTo(-r.pricer.header.vega, 4);
    expect(r.markToMarket.rows).toHaveLength(15);
    expect(r.summary.legs).toHaveLength(2);
    expect(r.summary.totalPremiumCr).toBeCloseTo(r.pricer.header.premium / 1e7, 9);
  });
});

describe("Option positions with no payoff rows: outputs tied to product terms", () => {
  const r = run(BOOKS["bull-call-spread"]);

  it("leaves the coupon, its return, protection, leverage and target blank instead of inventing them", () => {
    const h = r.pricer.header;
    for (const v of [h.coupon, h.achievedCoupon, h.irr, h.protectionLoss, r.summary.irr, r.productDescription.irr, r.productDescription.greeks.leverage, r.productDescription.greeks.targetLevel, r.structure.maxCoupon]) {
      expect(Number.isNaN(v)).toBe(true);
    }
    expect(h.spreadPayouts).toEqual([]);
    expect(r.structure.spreadParticipations).toEqual([]);
  });

  it("solves the Inbuilt so the pots return the notional, and titles the book by its Product Name", () => {
    expect(r.pricer.header.payout / (r.inputs.notionalCr * 1e7)).toBeCloseTo(1, 9);
    expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
    expect(r.productDescription.maturityCr).toBeCloseTo(r.inputs.notionalCr, 6);
    expect(r.productDescription.title).toBe("5 Year Sensex Custom Option Book For ₹100 Crore");
    expect(run(BOOKS["bull-call-spread"], { productName: "Call Spread" }).productDescription.title).toBe("5 Year Sensex Call Spread For ₹100 Crore");
  });

  it("raises no loss cap warning", () => {
    expect(r.warnings.filter((w) => w.code === "loss-cap")).toEqual([]);
  });
});

describe("Option positions: validation", () => {
  const codes = (positions: OptionPosition[], extra: Partial<PricingInputs> = {}) => {
    const r = computeHedgingSheet(book(positions, extra), market);
    return r.ok ? [] : r.errors.map((e) => `${e.field} ${e.code}`);
  };

  it("needs payoff rows or a position, and at most 100 positions", () => {
    expect(codes([])).toEqual(["positions positions-empty-payoff-empty"]);
    expect(codes(Array.from({ length: MAX_POSITIONS + 1 }, () => pos(100, "P", "B")))).toEqual(["positionCount leg-count"]);
    // A hundred puts at quantity 1 cost more than the product can fund; at 0.01 each the goal seek solves.
    expect(codes(Array.from({ length: MAX_POSITIONS }, () => pos(100, "P", "B", 0.01)))).toEqual([]);
    expect(validateStructure(book([]))[0]!.message).toBe("Add Payoff Rows Or Option Positions");
  });

  it("needs a strike above zero, a type, a side to sign a typed quantity, and a typed quantity above zero", () => {
    expect(codes([pos(0, "P", "B")])).toEqual(["positions.0.percent strike-positive"]);
    expect(codes([pos(100, "P", "B"), pos(NaN, "P", "B")])).toEqual(["positions.1.percent strike-positive"]);
    expect(codes([{ ...pos(100, "P", "B"), type: "" as never }])).toEqual(["positions.0.type leg-type"]);
    expect(codes([{ ...pos(100, "P", "B"), side: "" }])).toEqual(["positions.0.side leg-side"]);
    expect(codes([pos(100, "P", "B", 0)])).toEqual(["positions.0.quantity quantity"]);
    expect(codes([pos(100, "P", "B", -1)])).toEqual(["positions.0.quantity quantity"]);
    const [issue] = validateStructure(book([pos(100, "P", "B", 0)]));
    expect(issue!.message).toBe("Position 1 Quantity Is 0: A Typed Quantity Must Be Above 0 And At Most 1000; Buy Or Sell Gives The Sign");
  });

  it("still checks the schedule, spot and notional the book shares with any product", () => {
    expect(codes([pos(100, "P", "B")], { notionalCr: 0 })).toEqual(["notionalCr notionalCr-positive"]);
    expect(codes([pos(100, "P", "B")], { tenorDays: 0 })).toContain("tenorDays tenor");
  });

  it("builds no strikes for an empty book, and the book is its own payoff", () => {
    expect(buildStrikes(book([]), 82500)).toEqual([]);
    expect(payoffBookGap(book([pos(100, "P", "B")]), [], 82500)).toBe(0);
  });
});
