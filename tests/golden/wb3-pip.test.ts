import { describe, expect, it } from "vitest";

import { checkDayOne, goldenProduct } from "./workbook-checks";
import { productOf, W3, WB3_PIP } from "./workbook-setups";
import { price, workbookInputs, workbookMarket } from "./workbooks";

const pip = productOf(W3, "3Y Nifty Portfolio Insurance Product (PIP)");

/**
 * Workbook 3, PIP 3 Yr of 13-Oct-2021 (spec §4): principal back plus 4.4 × the fall for falls up to 20%, one Slope of −4.4 from
 * 80% to 100%. The 100% Put and Call share one strike: the Call takes the top slope less every other Call, 0, and the Put all 4.4,
 * so no futures are left. The unused slots, a 200% Call, 198%, 70% and 10% Puts, price at 0 units with the leg-zero warning.
 * Pricer O8 grows the premium at L8, the NBFC rate, where every other product uses M8: a workbook typo. The app grows premium at
 * the Premium Growth Rate; this test feeds the NBFC rate as the premium growth rate only to reproduce the saved values. Row 36
 * is each expiry's Fwd Sell rate as is.
 *
 * Not compared, each typed or stale (spec §11): the saved H8 and F8, the goal seek not re-run, so the re-solved 5.98381% is
 * checked instead; the MTM E column, typed by older macro runs at other notionals, so the MTM H:K that follow it are not; the
 * Day 1 inputs C3, C4, F2 and F3 are typed (fed), and F3 = 24.22% is not F2 × √365, which the app derives, so the exchange and
 * stressed blocks and the margin table N8:N22 are not compared.
 */
describe("Workbook 3: PIP 3 Yr, 13-Oct-2021", () => {
  const r = goldenProduct(W3, pip, WB3_PIP, { pd: { expectRows: 22 }, staleGoalSeek: true });

  it("warns that the four unused slots hold nothing", () => {
    expect(r.warnings.filter((w) => w.code === "leg-zero").map((w) => w.message)).toEqual([
      "Position At 200% Has No Quantity",
      "Position At 198% Has No Quantity",
      "Position At 70% Has No Quantity",
      "Position At 10% Has No Quantity",
    ]);
  });

  it("level 4: the Day 1 hedge row at 0% and its quantity, the Summary's vega fed", () => {
    // Day1 C4 hedges at 27-Jun-2024, which is no leg expiry of the PIP's single 26-Dec-2024: the hedge is priced on a schedule that
    // holds it. The hedge row reads only the market and its own terms; the book's vega is the Summary's, H18.
    const inputs = {
      ...workbookInputs(W3, pip, WB3_PIP),
      expiryCount: 2,
      expiryDates: ["2024-06-27", "2024-12-26"],
      hedgeExpiryIndex: 0,
      hedgeStrike: 16500,
      dailyVol: 0.0127,
    };
    const day1 = price(inputs, workbookMarket(W3));
    expect(day1.summary.hedgeExpiry).toBe("2024-06-27");
    checkDayOne(day1, W3, -0.015689655710922148);
  });
});
