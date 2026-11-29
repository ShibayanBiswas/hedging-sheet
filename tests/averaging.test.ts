import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { expiriesEvery, snapExpiry } from "@/lib/engine/schedule";
import type { HedgingResult, PricingInputs } from "@/lib/engine/types";

import { fixtureDraft } from "./helpers/draft-run";

/**
 * Averaging over the observation expiries: every position is held in equal parts at every expiry, in two halves, so its
 * contracts over the expiries of one half add up to units × notional ÷ start ÷ 2 whatever the count and the spacing. The book
 * then pays the average of the payoff at each expiry, which is the product's payoff when that is what the term sheet averages
 * (an average of returns), and the desk's strip hedge of an Asian payoff on the average level.
 */
const market = seedMarketData();

const schedules: Array<[string, string[]]> = [
  ["one expiry", [snapExpiry("2031-03-15", "Sensex")]],
  ["two expiries a month apart", expiriesEvery(1, "2030-12-26", 2, "Sensex")],
  ["five at uneven gaps: 1, 3, 9, 20 and 41 months out", [1, 3, 9, 20, 41].map((m) => snapExpiry(`20${27 + Math.floor((10 + m) / 12)}-${String(((10 + m) % 12) + 1).padStart(2, "0")}-15`, "Sensex"))],
  ["twelve quarterly", expiriesEvery(3, "2028-03-30", 12, "Sensex")],
  ["120 monthly over ten years", expiriesEvery(1, "2027-01-28", 120, "Sensex")],
];

describe("averaging over any number of observation expiries at any spacing", () => {
  for (const [name, dates] of schedules) {
    it(name, () => {
      const d = fixtureDraft();
      const inputs = { ...d, tenorDays: 3900, expiryCount: dates.length, expiryDates: dates } as unknown as PricingInputs;
      const r = computeHedgingSheet(inputs, market) as HedgingResult;
      expect(r.ok ? [] : (r as unknown as { errors: Array<{ message: string }> }).errors.map((e) => e.message)).toEqual([]);
      expect(r.schedule.expiries).toEqual(dates);
      const start = r.structure.startLevel;
      const notional = inputs.notionalCr * 1e7;
      expect(r.pricer.legs).toHaveLength(r.structure.strikes.length * dates.length);
      r.structure.strikes.forEach((slot, k) => {
        const legs = r.pricer.legs.filter((l) => l.blockIndex === k);
        expect(legs.map((l) => l.expiryIndex)).toEqual(dates.map((_, j) => j));
        // Equal parts at every expiry, and one half of the whole position over them all.
        for (const l of legs) expect(l.contracts).toBeCloseTo(legs[0]!.contracts, 12);
        const total = legs.reduce((a, l) => a + l.contracts, 0);
        expect(Math.abs(total - (slot.units * notional) / start / 2)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(total)));
        expect(legs.every((l) => Number.isFinite(l.price) && Number.isFinite(l.vega))).toBe(true);
      });
      expect(Number.isFinite(r.summary.actualInbuilt)).toBe(true);
    });
  }
});
