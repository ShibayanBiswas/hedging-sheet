import { describe, expect, it } from "vitest";

import { pricingParamsSchema, volSurfaceSchema } from "@/lib/db/schemas";
import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet, legKey, tenorInWords } from "@/lib/engine/hedging-sheet";
import type { MarketData } from "@/lib/engine/types";

import fixtureParams from "../fixtures/pricing-params.json";
import fixtureSurface from "../fixtures/surface.json";
import { G0_OPTIONS, g0Inputs } from "../golden/cases";

/** The seed market with every volatility of the surface set to one value. */
function flatSurface(volPercent: number): MarketData {
  const market = seedMarketData();
  return { ...market, surface: { ...market.surface, volsPercent: market.surface.volsPercent.map((row) => row.map(() => volPercent)) } };
}

describe("Edge · a leg or the hedge at no volatility", () => {
  it("a surface of 0% names the position and its expiry, instead of Could Not Solve", () => {
    const r = computeHedgingSheet(g0Inputs(), flatSurface(0), G0_OPTIONS);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({ code: "leg-vol", field: "positions.0.percent" });
    expect(r.errors[0]!.message).toMatch(/^Position 1 At 137% Expiring \d{2}-[A-Z][a-z]{2}-\d{4} Has No Volatility: The Surface Gives 0\.00%$/);
  });

  it("the hedge option read off a surface of 0%, every leg's own volatility typed, names the hedge option and its expiry", () => {
    const inputs = g0Inputs();
    const legVolOverrides: Record<string, number> = {};
    inputs.strikePercents.forEach((_, b) => inputs.expiryDates.forEach((_, e) => (legVolOverrides[legKey(b, e)] = 0.2)));
    const r = computeHedgingSheet({ ...inputs, legVolOverrides }, flatSurface(0), G0_OPTIONS);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toMatchObject({ code: "leg-vol", field: "hedgeStrike" });
    expect(r.errors[0]!.message).toMatch(/^The Hedge Option At 76,800 Expiring \d{2}-[A-Z][a-z]{2}-\d{4} Has No Volatility: The Surface Gives 0\.00%$/);
  });

  it("a typed Hedge Fair Volatility of 0 is refused before pricing, as it was", () => {
    const r = computeHedgingSheet({ ...g0Inputs(), hedgeVolOverride: 0 }, seedMarketData(), G0_OPTIONS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatchObject({ code: "hedge-vol", field: "hedgeVolOverride" });
  });

  it("the default product still prices, every hedge number finite", () => {
    const r = computeHedgingSheet(g0Inputs(), seedMarketData(), G0_OPTIONS);
    expect(r.ok).toBe(true);
    if (r.ok) expect(Number.isFinite(r.dayOneVegaHedge.quantity)).toBe(true);
  });
});

describe("Edge · the product title for a short tenor", () => {
  it("reads whole years from half a year, months below that and days below a month: never 0 Year", () => {
    expect([1940, 365, 183, 182, 120, 31, 20, 1].map(tenorInWords)).toEqual(["5 Year", "1 Year", "1 Year", "6 Month", "4 Month", "1 Month", "20 Day", "1 Day"]);
  });
});

describe("Edge · bounds on saved reference data", () => {
  const params = { ...fixtureParams } as Record<string, unknown>;
  delete params.monthKey;

  it("refuses a forward sell rate saved as 5.5 instead of 0.055, and takes 0.055", () => {
    expect(pricingParamsSchema.safeParse({ ...params, forwardSellRate: 5.5 }).success).toBe(false);
    expect(pricingParamsSchema.safeParse({ ...params, forwardSellRate: 0.055 }).success).toBe(true);
  });

  it("refuses a rate curve point in % past 100, and a dividend date that is no calendar day", () => {
    expect(pricingParamsSchema.safeParse({ ...params, rateCurve: [{ years: 1, ratePercent: 650 }] }).success).toBe(false);
    expect(pricingParamsSchema.safeParse({ ...params, dividends: [{ date: "2026-13-45", amount: 1 }] }).success).toBe(false);
  });

  it("refuses a volatility of 0 or past 500%, strike columns out of order, and an expiry that is no calendar day", () => {
    const surface = fixtureSurface as unknown as { volsPercent: number[][]; moneyness: number[]; expiries: string[] };
    expect(volSurfaceSchema.safeParse(fixtureSurface).success).toBe(true);
    const zero = surface.volsPercent.map((row, i) => (i === 0 ? [0, ...row.slice(1)] : row));
    expect(volSurfaceSchema.safeParse({ ...fixtureSurface, volsPercent: zero }).success).toBe(false);
    const huge = surface.volsPercent.map((row, i) => (i === 0 ? [501, ...row.slice(1)] : row));
    expect(volSurfaceSchema.safeParse({ ...fixtureSurface, volsPercent: huge }).success).toBe(false);
    expect(volSurfaceSchema.safeParse({ ...fixtureSurface, moneyness: [...surface.moneyness].reverse() }).success).toBe(false);
    expect(volSurfaceSchema.safeParse({ ...fixtureSurface, expiries: ["2026-02-30", ...surface.expiries.slice(1)] }).success).toBe(false);
  });
});
