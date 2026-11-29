import { describe, expect, it } from "vitest";

import { startLevel } from "@/lib/engine/structure";

import { checkDayOne, goldenProduct } from "./workbook-checks";
import { productOf, W4, WB4_RANGE_BOUND } from "./workbook-setups";
import { price, workbookInputs, workbookMarket } from "./workbooks";

const rbm = productOf(W4, "3Y Nifty Range Bound Magnifier");

/**
 * Workbook 4, 3 Yr Range Bound Magnifier of 13-Jul-2021 (spec §5): the G0 shape from 106% with a 70% OTM put, and a give-back
 * Spread of −6 from 135% to 140%: 30% of the coupon lost there. Its two calls are real calls, so the cash part stays the 59%
 * plateau. Start level ROUNDUP(spot + 150, −2), 16,000, the same as round down plus 200 at this spot. Margin is the typed
 * 27.219% of the notional. Row 36 is each expiry's Fwd Sell rate as is.
 *
 * Below −80% the option book is the truth: the client keeps losing at 0.25 per point, −55% at −100%. The workbook's Product
 * Description formula rises again there, MAX(−100%, 1.25p) clipping before the floor term, a spreadsheet artefact; those cells
 * are not compared.
 *
 * Not compared, each typed or stale (spec §11): Summary R10 is typed, not from the MTM (fed as the fixed share); the Product
 * Description's K32:K34 are typed, and they agree with the give-back row, so they are compared; the grid holds no point below
 * −80%, where the formula as written rises; the MTM E column is typed by older runs at other notionals, so the MTM H:K that follow
 * it are not compared; the Day 1 inputs C3, C4, F2 and F3 are typed (fed), and F3 is not F2 × √365, so the exchange and stressed
 * blocks and N8:N22 are not compared.
 */
describe("Workbook 4: 3 Yr Range Bound Magnifier, 13-Jul-2021", () => {
  const r = goldenProduct(W4, rbm, WB4_RANGE_BOUND, { pd: { expectRows: 22 } });

  it("prices the 135% and 140% calls as real calls and the 20% slot at no quantity", () => {
    expect(r.structure.strikes.filter((s) => s.optionType === "C").map((s) => `${s.percent} ${s.units.toFixed(9)} ${s.parityFutures}`)).toEqual(["140 6.000000000 false", "135 -6.000000000 false"]);
    expect(r.pricer.header.futuresAdjustment).toBe(0);
    expect(r.warnings.map((w) => w.message)).toContain("Position At 20% Has No Quantity");
  });

  it("starts as =ROUNDUP(B2 + 150, −2) at any spot: 16,000 at the workbook's 15,818.56 and 16,100 at 15,860", () => {
    const inputs = workbookInputs(W4, rbm, WB4_RANGE_BOUND);
    expect(startLevel(inputs)).toBe(16000);
    expect(startLevel({ ...inputs, spot: 15860 })).toBe(16100);
    // Rounding down and adding 200 agreed only while the spot's last two digits were under 50.
    expect(startLevel({ ...inputs, spot: 15860, startLevelDirection: "down", startLevelOffset: 200, startLevelOffsetBefore: false })).toBe(16000);
  });

  it("level 4: the Day 1 hedge row at 0% and K26, the Summary's total vega J18 fed, and the engine's own quantity", () => {
    const day1 = price({ ...workbookInputs(W4, rbm, WB4_RANGE_BOUND), hedgeStrike: 15500, dailyVol: 0.0139, hedgeExpiryIndex: 1 }, workbookMarket(W4));
    expect(day1.summary.hedgeExpiry).toBe("2024-06-27");
    checkDayOne(day1, W4, 0.010745247310464086);
    // The engine's book vega is the Summary's to 1e-9, so its own quantity is K26 too.
    expect(Math.abs(day1.dayOneVegaHedge.quantity - 1223.8172848645147) / 1223.8172848645147).toBeLessThan(1e-6);
  });
});
