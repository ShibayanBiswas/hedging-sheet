import { describe, expect, it } from "vitest";

import { defaultInputs, linkedPremiumRate, seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { brentSolve } from "@/lib/engine/solver";
import type { HedgingResult, MarketData } from "@/lib/engine/types";
import { normalizeVolSurface } from "@/lib/engine/vol-surface";
import { validateDeskInputs } from "@/lib/validation/inputRules";

import { fixtureDraft } from "../helpers/draft-run";
import { fixtureInputs } from "../helpers/fixture";

/**
 * The independent backend audit of 29 Nov 2026: a run that is not a number is never reported as solved, a typed volatility
 * of 0 or less is refused, a stress move past 100% is named, a hedge option with no vega is named, a Nifty book whose dividends
 * cannot be scaled says so, and the Premium Growth Rate follows the month's Forward Sell Rate plus the spread.
 */
const market = seedMarketData();
const base = defaultInputs({ valuationDate: "2026-11-27", spot: 85000, dailyVol: 0.009 });
const run = (over: object, m: MarketData = market) => computeHedgingSheet({ ...base, ...over } as never, m);
const codes = (r: ReturnType<typeof run>) => (r.ok ? [] : r.errors.map((e) => e.code));

describe("F1: a run that is not a number is never solved", () => {
  it("Brent's method does not converge on a function that is NaN, infinite or NaN at its root", () => {
    expect(brentSolve(() => NaN, -1e9, 1e9).converged).toBe(false);
    expect(brentSolve(() => Infinity, -1, 1).converged).toBe(false);
    // NaN at an end of the bracket: nothing can be said of a root, even one inside.
    expect(brentSolve((x) => (x > 0.5 ? NaN : x - 0.25), -1, 1).converged).toBe(false);
    expect(brentSolve((x) => (Math.abs(x - 0.3) < 1e-3 ? NaN : x - 0.3), -1, 1).converged).toBe(false);
    expect(brentSolve((x) => x - 0.3, -1, 1)).toMatchObject({ converged: true, root: expect.closeTo(0.3, 9) });
  });

  it("a Hedge Fair Volatility of 0 or below is refused with its own message, not priced to NaN", () => {
    for (const v of [0, -0.05, 2.5]) {
      const r = run({ hedgeVolOverride: v });
      expect(codes(r), String(v)).toEqual(["hedge-vol"]);
      if (!r.ok) expect(r.errors[0]!.message).toMatch(/^The Hedge Fair Volatility Of -?\d+\.\d\d% Must Be Above 0% And At Most 200%$/);
    }
    expect(run({ hedgeVolOverride: 0.2 }).ok).toBe(true);
  });

  it("a leg volatility of 0 or below is refused", () => {
    expect(codes(run({ legVolOverrides: { "0-0": 0 } }))).toEqual(["leg-vol"]);
    expect(codes(run({ legVolOverrides: { "0-0": -0.1 } }))).toEqual(["leg-vol"]);
    expect(run({ legVolOverrides: { "0-0": 0.25 } }).ok).toBe(true);
  });

  it("a stress move of 100% or more is named, in the engine and on the Shock Sigmas field", () => {
    for (const over of [{ stressSigmas: 6, stressDays: 30, dailyVol: 0.031 }, { stressSigmas: 20, stressDays: 30, dailyVol: 0.01 }]) {
      const r = run(over);
      expect(codes(r)).toEqual(["stress-move"]);
      if (!r.ok) expect(r.errors[0]!.message).toMatch(/So The Stressed Spot Would Be At Or Below Zero$/);
      const field = validateDeskInputs({ ...fixtureDraft(), ...over }, { today: "2026-11-29" }).find((e) => e.field === "stressSigmas");
      expect(field).toMatchObject({ kind: "invalid", code: "stress-move" });
    }
    // 6 sigmas over 2 days at a 10% daily volatility is an 85% move: it prices.
    expect(run({ stressSigmas: 6, stressDays: 2, dailyVol: 0.1 }).ok).toBe(true);
  });

  it("every run that is reported solved has a finite margin, payout and a goal seek on its target", () => {
    for (const over of [{}, { marginRule: "deltaNotional", marginRate: 0.3 }, { marginRule: "fixedShare", marginRate: 0.2 }, { stressSigmas: 6, stressDays: 2, dailyVol: 0.1 }]) {
      const r = run(over) as HedgingResult;
      expect(r.ok).toBe(true);
      expect([r.summary.margin, r.pricer.header.payout, r.pricer.header.nbfcAmount, r.summary.actualInbuilt].every(Number.isFinite)).toBe(true);
      expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
    }
  });
});

describe("F3: a hedge option with almost no vega", () => {
  it("names the hedge strike, with the strike first in its fix, instead of a Could Not Solve that blames the rates", () => {
    for (const over of [{ hedgeStrike: 1000 }, { hedgeVolOverride: 0.003 }]) {
      const r = run(over);
      expect(codes(r)).toEqual(["hedge-vega"]);
      if (!r.ok) {
        expect(r.errors[0]!.field).toBe("hedgeStrike");
        expect(r.errors[0]!.message).toMatch(/Has Almost No Vega/);
        expect(r.errors[0]!.fix).toMatch(/^Move the Hedge Strike nearer the spot/);
      }
    }
  });
});

describe("F4: a Nifty book whose dividends cannot be scaled says so", () => {
  const nifty = fixtureInputs({ underlying: "Nifty", spot: 24000, hedgeStrike: 24200 });
  const without = (key: "referenceSensexPrice" | "referenceUnderlyingPrice"): MarketData => ({ ...market, surface: normalizeVolSurface({ ...market.surface, [key]: undefined }) });

  it("warns, naming the missing Reference Price, and still prices", () => {
    for (const [key, name] of [["referenceSensexPrice", "Sensex"], ["referenceUnderlyingPrice", "Nifty"]] as const) {
      const r = computeHedgingSheet(nifty, without(key));
      expect(r.ok).toBe(true);
      const w = r.warnings.find((x) => x.code === "dividend-scale");
      expect(w?.message, name).toContain(`No Reference ${name} Price`);
    }
  });

  it("is silent with both prices, and for a Sensex book", () => {
    expect(computeHedgingSheet(nifty, market).warnings.some((w) => w.code === "dividend-scale")).toBe(false);
    expect(computeHedgingSheet(fixtureInputs(), without("referenceSensexPrice")).warnings.some((w) => w.code === "dividend-scale")).toBe(false);
  });
});

describe("F2: the Premium Growth Rate the workbook links", () => {
  it("is the valuation month's Forward Sell Rate plus the Premium Rate Spread, as Summary C5", () => {
    // The built in grid: 5.5% from October 2026, so 6.5% then, the old fixed default.
    expect(linkedPremiumRate(market, "2026-10-28")).toBe(0.065);
    const november = { ...market, surface: { ...market.surface, pricingParams: [...market.surface.pricingParams, { date: "2026-11-01", volBump: 0, fwdSellRate: 0.066 }] } };
    expect(linkedPremiumRate(november, "2026-11-29")).toBe(0.076);
    expect(linkedPremiumRate({ ...november, params: { ...november.params, premiumRateSpread: 0.015 } }, "2026-11-29")).toBe(0.081);
    expect(linkedPremiumRate(market, "")).toBeNaN();
  });

  it("Default Values starts linked and Blank Inputs typed", async () => {
    const { defaultDraft, blankInputs } = await import("@/lib/inputs/draft");
    expect(defaultDraft({ valuationDate: "2026-10-28" }).premiumRateAuto).toBe(true);
    expect(blankInputs().premiumRateAuto).toBe(false);
  });
});
