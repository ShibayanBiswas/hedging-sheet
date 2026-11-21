import { describe } from "vitest";

import { goldenProduct } from "./workbook-checks";
import { productOf, W2, WB2_ACCELERATOR, WB2_MAGNIFIER } from "./workbook-setups";

/**
 * Workbook 2, 3 Yr Accelerator And Magnifier of 23-Jun-2020 (spec §3): the G0 shape with a 2 point protection band, start level
 * QUOTIENT + 300, margin delta × spot × 30% (Accelerator) and 25% (Magnifier). The Magnifier's 100% put carries 1.07 units: its
 * 0.01% first spread rounds to one rupee point at the 10,700 start, and the rule measures spreads over the rupee width.
 *
 * Not compared: Summary H9 and H10 are typed (fed here as the spreads' levels); the older MTM sheet's D column is typed; the
 * Product Description describes the Accelerator only, so the Magnifier has no grid. There is no Day 1.
 */
describe("Workbook 2: 3 Yr Accelerator And Magnifier, 23-Jun-2020", () => {
  goldenProduct(W2, productOf(W2, "3Y Nifty Accelerator"), WB2_ACCELERATOR, { pd: { expectRows: 22 } });
  goldenProduct(W2, productOf(W2, "3Y Nifty Magnifier"), WB2_MAGNIFIER);
});
