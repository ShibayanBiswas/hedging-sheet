import { describe, expect, it } from "vitest";

import { goldenProduct } from "./workbook-checks";
import { productOf, W5, WB5_PRODUCTS } from "./workbook-setups";

/**
 * Workbook 5, Draft Hedging Sheet of 23-Jul-2019 (spec §6): eight live products, one expiry each, rupee strikes not rounded and
 * no contracts divisor. The margin is a cost: AVERAGE of the book's 20% futures margin and the outstanding ratio 834.54 ÷ 3,685.69,
 * funded at 3%, in the product cost; the pots have no margin pot. The Uncapped Accelerator's 160% call is on Offer.
 *
 * Not compared, each typed or stale (spec §11): the 1.4-unit floor puts' prices are typed 5 in J48, Q48, AB48, AL48, AS48 and
 * AZ48, so those columns compare for units, rates and volatility only, and the pots are checked with the typed prices fed; the
 * saved H7 and H10 (2019 Nifty Accelerator and its 7 Year) are stale, so the re-solved 7.83111% is checked for both; Summary
 * C18:E18 point at the wrong Pricer columns; there is no Product Description, MTM or Day 1.
 */
describe("Workbook 5: Draft Hedging Sheet, 23-Jul-2019", () => {
  for (const { name, setup } of WB5_PRODUCTS) {
    goldenProduct(W5, productOf(W5, name), setup, { staleGoalSeek: name === "2019 Nifty Accelerator" || name === "2019 Nifty Accelerator 7 Year" });
  }

  it("re-solves both stale Accelerators to the same 7.83111% Inbuilt: their terms per rupee of notional are the same", () => {
    const a = productOf(W5, "2019 Nifty Accelerator").goalSeek!;
    const b = productOf(W5, "2019 Nifty Accelerator 7 Year").goalSeek!;
    expect(a.IB_resolved).toBeCloseTo(0.0783111128, 9);
    expect(b.IB_resolved).toBeCloseTo(0.0783111128, 9);
  });
});
