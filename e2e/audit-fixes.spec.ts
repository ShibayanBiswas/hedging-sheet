import { expect, test } from "./fixtures";

/**
 * The backend audit's fixes on the built app: the linked Premium Growth Rate with its Auto toggle, a Hedge Fair Volatility of
 * 0 refused back to the surface, a stress move past 100% named on its field, and the Start Level offset before rounding.
 */
test.use({ reducedMotion: "reduce" });

test.describe("Audit fixes", () => {
  test("the Premium Growth Rate follows the month's Forward Sell Rate plus the spread until typed, and Auto links it again", async ({ page, inputs }) => {
    await inputs.goto();
    // The mock clock is October 2026: 5.5% plus 1%.
    await expect(page.getByTestId("input-premiumRate")).toHaveAttribute("data-value", "0.065");
    await expect(page.getByTestId("premium-rate-status")).toHaveText("Calculated");
    await inputs.fill("input-premiumRate", "7");
    await expect(page.getByTestId("premium-rate-status")).toHaveText("Edited");
    await expect(page.getByTestId("input-premiumRateAuto")).not.toBeChecked();
    await page.getByTestId("input-premiumRateAuto").check();
    await expect(page.getByTestId("input-premiumRate")).toHaveAttribute("data-value", "0.065");
    await expect(page.getByTestId("premium-rate-status")).toHaveText("Calculated");
  });

  test("a Hedge Fair Volatility of 0 goes back to the surface with a note, and a stress move past 100% is named", async ({ page, inputs, nav, outputs }) => {
    await inputs.goto();
    await inputs.run();
    await nav.go("vega-hedge");
    await outputs.vegaHedge.hedgeVolOverride.fill("0");
    await outputs.vegaHedge.hedgeVolOverride.blur();
    await expect(page.getByTestId("note-hedgeVolOverride")).toHaveText("Must Be Above 0%: Back To The Surface");
    await expect(page.getByTestId("hedge-vol-status")).toHaveText("Surface");

    await nav.go("inputs");
    // 20 sigmas × 1% × √30 days is a 110% move.
    await inputs.fill("input-dailyVol", "1");
    await inputs.fill("input-stressDays", "30");
    await inputs.fill("input-stressSigmas", "20");
    await expect(page.locator("#group-8")).toContainText("would take the stressed spot to zero or below");
  });

  test("the Start Level Offset can apply before rounding, as ROUNDUP(spot + 150, −2)", async ({ page, inputs }) => {
    await inputs.goto();
    await inputs.fill("input-spot", "15860");
    await inputs.fill("input-startLevelUplift", "0");
    await inputs.fill("input-startLevelOffset", "150");
    // After rounding: ROUNDUP(15,860, −2) + 150. Before: ROUNDUP(15,860 + 150, −2).
    await expect(page.getByTestId("start-level")).toHaveText("16,050");
    await page.getByTestId("input-startLevelOffsetBefore-before").click();
    await expect(page.getByTestId("start-level")).toHaveText("16,100");
    await inputs.fill("input-startLevelOffset", "40");
    await expect(page.getByTestId("start-level")).toHaveText("15,900");
    await page.getByTestId("input-startLevelOffsetBefore-after").click();
    await expect(page.getByTestId("start-level")).toHaveText("15,940");
  });
});
