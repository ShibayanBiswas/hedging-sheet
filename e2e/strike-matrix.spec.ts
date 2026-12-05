import type { HedgingResult } from "../lib/engine/types";
import { expectMissingKink } from "./blank/helpers";
import { expect, test } from "./fixtures";
import { hook } from "./pipeline/helpers";

/** The side each default position must take: 137 Sell, 127 Buy, 125 Buy, 85 Sell, 84 Buy, 70 Buy. */
const SIDES = ["S", "B", "B", "S", "B", "B"] as const;
const flip = (s: "B" | "S") => (s === "B" ? "S" : "B");

test.describe("per position Option Type and Buy Or Sell", () => {
  test("each position set to the wrong side goes back to the side the payoff needs, with a note, and Run stays on", async ({ page, inputs }) => {
    test.setTimeout(180_000);
    await inputs.goto("default");
    for (let i = 0; i < SIDES.length; i++) {
      await expect(page.getByTestId(`input-positions-${i}-side`)).toHaveAttribute("data-value", SIDES[i]);
      await inputs.fill(`input-positions-${i}-side`, flip(SIDES[i]));
      await expect(page.getByTestId(`input-positions-${i}-side`)).toHaveAttribute("data-value", SIDES[i]);
      await expect(page.getByTestId(`note-positions-${i}-side`)).toHaveText(`Set To ${SIDES[i] === "B" ? "Buy" : "Sell"}, The Payoff Needs It`);
      await expect(page.getByTestId(`position-error-${i}`)).toHaveCount(0);
      await expect(inputs.runButton).toBeEnabled();
      await expect(inputs.dialog.root).toHaveCount(0);
    }
  });

  test("a mixed Call and Put book prices as the all Put book, and every leg shows its own type", async ({ page, inputs, nav }) => {
    test.setTimeout(180_000);
    await inputs.goto("default");
    await inputs.run();
    const puts = (await hook(page)).result as HedgingResult;

    await nav.go("inputs");
    for (const i of [0, 2, 4]) await inputs.fill(`input-positions-${i}-type`, "C");
    await inputs.run();
    const mixed = (await hook(page)).result as HedgingResult;
    expect(mixed.structure.strikes.map((s) => s.optionType)).toEqual(["C", "P", "C", "P", "C", "P"]);
    expect(Math.abs(mixed.summary.actualInbuilt - puts.summary.actualInbuilt)).toBeLessThan(1e-9);
    expect(Math.abs(mixed.summary.totalPremiumCr - puts.summary.totalPremiumCr)).toBeLessThan(1e-6);
    expect(mixed.summary.futuresAdjustmentCr).not.toBe(0);

    await nav.go("summary");
    await expect(page.locator("main")).toContainText("Futures Adjustment For Call Strikes");
    await expect(page.locator("main th", { hasText: "Buy Or Sell" }).first()).toBeVisible();
  });

  test("one and three give-back Spreads above the Coupon's keep the payoff priceable, Positions From Payoff putting one at each kink with the side the payoff needs", async ({ page, inputs }) => {
    test.setTimeout(300_000);
    for (const n of [1, 3]) {
      await inputs.goto("default");
      // Each Spread from 140% up, 5 points wide, gives back 5% at a participation of -1: the Coupon is still reached at 137%.
      for (let j = 0; j < n; j++) {
        await page.getByTestId("payoff-add-spread").click();
        // The first new row bends the payoff where no position sits yet: that shows under the positions, with no popup,
        // until Positions From Payoff.
        if (j === 0) await expectMissingKink(inputs, "100%");
        await inputs.fill(`input-payoffRows-${5 + j}-upper`, String(145 + 10 * j));
        await inputs.fill(`input-payoffRows-${5 + j}-lower`, String(140 + 10 * j));
        await inputs.fill(`input-payoffRows-${5 + j}-participation`, "-100");
      }
      await expect(page.getByTestId("max-coupon")).toContainText("102.50%");
      await page.getByTestId("positions-from-payoff").click();
      await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(6 + 2 * n);
      await expect(page.locator('[data-testid^="position-error-"]')).toHaveCount(0);
      await inputs.run();
      const r = (await hook(page)).result as HedgingResult;
      expect(r.structure.strikes).toHaveLength(6 + 2 * n);
      expect(r.structure.strikes.every((s) => s.side === (s.units < 0 ? "S" : "B"))).toBe(true);
      expect(r.structure.payoff.couponReach).toBeCloseTo(1.025, 12);
    }
  });
});
