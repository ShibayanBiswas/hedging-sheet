import { describe } from "vitest";

import { goldenProduct } from "./workbook-checks";
import { productOf, W1, WB1_PROTECTED_CALL } from "./workbook-setups";

/**
 * Workbook 1, 3 Yr Protected Call of 23-Jun-2020 (spec §2): a Slope of 1.6 from 19.5% to 107%, anchored on the 40% plateau above
 * 107%. Margin is delta × spot × 30%, growing at a typed 4.8%. The Accelerator and Magnifier rows are switched off at 1e-8 crore.
 *
 * Not compared, each typed or stale (spec §11): the Product Description's top block C3:G22 links to another workbook; its D31 = 100
 * is typed against a ₹5 crore notional, so D42, O38 and O39 are wrong; the older MTM sheet's D column is typed. There is no Day 1.
 */
describe("Workbook 1: 3 Yr Protected Call, 23-Jun-2020", () => {
  goldenProduct(W1, productOf(W1, "3Y Nifty Protected Call"), WB1_PROTECTED_CALL, { pd: { expectRows: 22 } });
});
