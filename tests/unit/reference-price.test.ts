import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import type { HedgingResult } from "@/lib/engine/types";
import { referencePriceForUnderlying, withReferencePrices } from "@/lib/engine/vol-surface";
import { tabSpecs } from "@/lib/exports/tab-specs";
import type { KeyValueSpec } from "@/lib/tables";

import { fixtureDraft } from "../helpers/draft-run";

/**
 * The Reference Nifty and Sensex Prices typed on Market Data: a desk-side override of the Yahoo close on or before the 1st. It
 * lives in the desk's inputs, prices on a copy of the surface, and never changes the shared surface itself.
 */
const market = seedMarketData();
const run = (d: ReturnType<typeof fixtureDraft>) => computeHedgingSheet(d, market) as HedgingResult;
const items = (specs: ReturnType<typeof tabSpecs>, id: string) => (specs.find((s) => s.id === id) as KeyValueSpec).items.map((x) => [x.label, x.value]);

describe("the Reference Price override", () => {
  const yahoo = referencePriceForUnderlying(market.surface, "Sensex");

  it("changes nothing when absent", () => {
    expect(withReferencePrices(market.surface, undefined)).toBe(market.surface);
    expect(withReferencePrices(market.surface, {})).toBe(market.surface);
  });

  it("moves the surface's strike axis, so every leg's volatility, and leaves the shared surface as it was", () => {
    const before = JSON.stringify(market.surface);
    const base = run(fixtureDraft());
    const edited = run({ ...fixtureDraft(), referencePriceOverrides: { Sensex: yahoo * 1.1 } });
    expect(JSON.stringify(market.surface)).toBe(before);
    expect(edited.pricer.legs.map((l) => l.surfaceVolatility)).not.toEqual(base.pricer.legs.map((l) => l.surfaceVolatility));
    expect(edited.summary.actualInbuilt).not.toBeCloseTo(base.summary.actualInbuilt, 6);
    // The start level and the rupee strikes come from the spot, not the reference price.
    expect(edited.structure.startLevel).toBe(base.structure.startLevel);
    // The typed price is the Yahoo one: the same run to the last digit.
    expect(run({ ...fixtureDraft(), referencePriceOverrides: { Sensex: yahoo } }).summary.actualInbuilt).toBe(base.summary.actualInbuilt);
  });

  it("moves only the volatilities, never the dividends: both indices price the dividend list as entered", () => {
    const nifty = fixtureDraft({ underlying: "Nifty", spot: 25000, hedgeStrike: 25000 });
    const base = run(nifty);
    const niftyPrice = referencePriceForUnderlying(market.surface, "Nifty");
    // The other index's price moves nothing in a Nifty book; its own moves the volatilities and leaves the dividends.
    expect(run({ ...nifty, referencePriceOverrides: { Sensex: yahoo * 0.9 } }).summary.actualInbuilt).toBe(base.summary.actualInbuilt);
    const edited = run({ ...nifty, referencePriceOverrides: { Nifty: niftyPrice * 1.1 } });
    expect(edited.pricer.legs.map((l) => l.dividends)).toEqual(base.pricer.legs.map((l) => l.dividends));
    expect(edited.pricer.legs.map((l) => l.surfaceVolatility)).not.toEqual(base.pricer.legs.map((l) => l.surfaceVolatility));
  });

  it("is recorded as edited in the Inputs export and shown on the Market Data export; absent, the Inputs export is as before", () => {
    const d = fixtureDraft();
    const plain = items(tabSpecs("inputs", { result: null, inputs: d, market }), "inputs-market").map(([l]) => l);
    expect(plain.some((l) => String(l).startsWith("Reference"))).toBe(false);
    const edited = { ...d, referencePriceOverrides: { Sensex: 80000 } };
    expect(items(tabSpecs("inputs", { result: null, inputs: edited, market }), "inputs-market")).toEqual(
      expect.arrayContaining([
        ["Reference Sensex Price", 80000],
        ["Reference Sensex Price Source", "Edited"],
      ]),
    );
    expect(items(tabSpecs("market-data", { result: null, inputs: edited, market }), "md-headline")).toContainEqual(["Reference Sensex Price", 80000]);
  });

  it("is checked by the engine's schema: a price must be above 0", () => {
    const r = computeHedgingSheet({ ...fixtureDraft(), referencePriceOverrides: { Sensex: -1 } }, market);
    expect(r.ok).toBe(false);
  });
});
