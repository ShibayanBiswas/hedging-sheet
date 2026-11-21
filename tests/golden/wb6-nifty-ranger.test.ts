import { describe, expect, it } from "vitest";

import { clientReturn } from "@/lib/engine/structure";

import { goldenProduct } from "./workbook-checks";
import { productOf, W6, WB6_RANGER } from "./workbook-setups";

/**
 * Workbook 6, Nifty Ranger Customized of 03-Feb-2020, an xlsb (spec §7): the G0 shape with a 1:1 give-back Slope of −1 from 145%
 * to 300%, both calls real and on Offer. The margin is a cost with the outstanding ratio 1,167 ÷ 4,410.
 *
 * Priced exactly as the payoff rows say, as the Pricer prices its typed terms: the client's coupon falls to 0 at +117% and the
 * client loses principal above that, to −83% at +200%. That is what the rows and the workbook's book give; whether it is the
 * product the notes describe is the desk's call (spec §13.1, docs/payoff-terms.md).
 *
 * Not compared, each typed or stale (spec §11): Summary D9 and F9 hold a stale 75% coupon against the priced 72%; Summary D17 is a
 * typed date; the Pricer notes P15:P18 disagree with the priced terms; there is no Product Description, MTM or Day 1.
 */
describe("Workbook 6: Nifty Ranger Customized, 03-Feb-2020", () => {
  const r = goldenProduct(W6, productOf(W6, "Nifty Ranger (customised)"), WB6_RANGER);

  it("replicates the rally loss the rows describe: 72% to +45%, 0 at +117%, −83% from +200%", () => {
    expect(clientReturn(r.inputs, 0.3)).toBeCloseTo(0.72, 12);
    expect(clientReturn(r.inputs, 1.17)).toBeCloseTo(0, 12);
    expect(clientReturn(r.inputs, 2)).toBeCloseTo(-0.83, 12);
    expect(clientReturn(r.inputs, 3)).toBeCloseTo(-0.83, 12);
  });
});
