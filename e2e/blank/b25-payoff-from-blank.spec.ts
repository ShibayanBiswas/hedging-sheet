import type { Page } from "@playwright/test";

import { expect, test } from "../fixtures";
import type { InputsPage } from "../pages";
import { FILL, fillBlankUntil } from "./helpers";

/**
 * B25 Payoff Terms built from Blank Inputs, every step by hand: add each kind of row, type its numbers in %, change a kind, move
 * and remove a row, give the top Spread the Coupon's rest with Fill From Coupon, press Positions From Payoff, then Run. The
 * owner's example gives G0's kinks; a capital protected call gives its two.
 */
test.use({ reducedMotion: "reduce" });

const row = (i: number, k: string) => `input-payoffRows-${i}-${k}`;

/** The steps after Payoff Terms, as the valid fill types them. */
async function fillTheRest(inputs: InputsPage) {
  const from = FILL.findIndex(([id]) => id === "input-nbfcRate");
  for (const [id, value] of FILL.slice(from)) await inputs.fill(id, value);
  await inputs.dialog.dismissAll();
}

async function add(page: Page, kind: "spread" | "slope" | "step") {
  await page.getByTestId(`payoff-add-${kind}`).click();
}

test.describe("B25 Payoff Terms from Blank Inputs", () => {
  test("B25.1 the owner's example, row by row: the units read as %, Fill From Coupon, then G0's kinks and a run", async ({ page, inputs }) => {
    test.setTimeout(180_000);
    await fillBlankUntil(inputs, "payoff-add-spread");
    await expect(page.getByTestId("payoff-empty")).toBeVisible();
    await expect(page.getByTestId("payoff-kinks")).toHaveText("No Kinks Yet: Fill Every Row To See Where The Payoff Bends.");

    await add(page, "spread");
    // Every cell names itself and shows its unit.
    for (const [k, name] of [["lower", "From"], ["upper", "To"], ["participation", "Participation"]] as const) {
      await expect(page.getByRole("textbox", { name: `Row 1 ${name} %` })).toHaveAttribute("data-testid", row(0, k));
    }
    await inputs.fill(row(0, "lower"), "125");
    await inputs.fill(row(0, "upper"), "127");
    await inputs.fill(row(0, "participation"), "100");
    await expect(inputs.field(row(0, "participation"))).toHaveAttribute("data-value", "1");
    await expect(page.getByTestId("payoff-pays-0")).toHaveText("2.000%");

    await add(page, "spread");
    await inputs.fill(row(1, "lower"), "127");
    await inputs.fill(row(1, "upper"), "137");
    await expect(page.getByTestId("max-coupon")).toHaveText("Row 2 Has No Participation Yet: Type One, Or Fill It From The Coupon");
    await page.getByTestId("payoff-fill-from-coupon").click();
    await expect(page.getByTestId("payoff-1-participation-status")).toHaveText("From Coupon");
    await expect(inputs.field(row(1, "participation"))).toHaveValue("1,005.00");
    await expect(page.getByTestId("payoff-pays-1")).toHaveText("100.500%");

    await add(page, "step");
    await inputs.fill(row(2, "level"), "85");
    await inputs.fill(row(2, "band"), "1");
    await inputs.fill(row(2, "size"), "24");
    await expect(page.getByTestId("payoff-pays-2")).toHaveText("-24.000%");

    await add(page, "slope");
    await inputs.fill(row(3, "lower"), "0");
    await inputs.fill(row(3, "upper"), "85");
    await inputs.fill(row(3, "slope"), "160");
    await expect(inputs.field(row(3, "slope"))).toHaveAttribute("data-value", "1.6");

    // A row added by mistake: its kind changed, moved up and removed again leaves the payoff as it was.
    await add(page, "slope");
    await page.getByTestId("payoff-kind-4").selectOption("step");
    await expect(page.getByRole("textbox", { name: "Row 5 At %" })).toBeVisible();
    await page.getByTestId("payoff-up-4").click();
    await expect(page.getByTestId("payoff-kind-3")).toHaveValue("step");
    await page.getByTestId("payoff-remove-3").click();
    await expect(page.getByTestId("payoff-kind-3")).toHaveValue("slope");
    await expect(page.locator('[data-testid^="payoff-row-"]')).toHaveCount(4);

    await add(page, "slope");
    await inputs.fill(row(4, "lower"), "0");
    await inputs.fill(row(4, "upper"), "70");
    await inputs.fill(row(4, "slope"), "-100");
    await inputs.fill("input-payoffAnchor-value", "0");

    await expect(page.getByTestId("max-coupon")).toHaveText("Rows Pay 102.50% · Coupon 102.50% ✓ · Row 2's Participation Is Set From The Coupon");
    await expect(page.getByTestId("payoff-pays-3")).toHaveText("-136.000%");
    await expect(page.getByTestId("payoff-pays-4")).toHaveText("70.000%");
    await expect(page.getByTestId("payoff-kinks")).toHaveText(
      "Kinks, Where A Position Is Needed: 137.000% Sell 10.050 Units · 127.000% Buy 9.050 Units · 125.000% Buy 1.000 Units · 85.000% Sell 25.600 Units · 84.000% Buy 24.000 Units · 70.000% Buy 1.000 Units",
    );
    await expect(page.getByTestId("payoff-range")).toHaveText("102.50% · -90.00%");
    await expect(page.getByTestId("payoff-protection")).toHaveText("15.00%");

    await page.getByTestId("payoff-positions-from-payoff").click();
    await expect(page.getByTestId("positions-chip")).toHaveText("6 Positions");
    await fillTheRest(inputs);
    await inputs.run();
    await expect(page).toHaveURL(/\/summary$/);
    await expect(page.getByTestId("table-summary-headline")).toBeVisible();
  });

  test("B25.2 a capital protected call from blank: one Spread, the Coupon matching it, two kinks and a run", async ({ page, inputs }) => {
    test.setTimeout(180_000);
    await fillBlankUntil(inputs, "payoff-add-spread");
    await inputs.fill("input-coupon", "30");
    await add(page, "spread");
    await inputs.fill(row(0, "lower"), "100");
    await inputs.fill(row(0, "upper"), "130");
    await inputs.fill(row(0, "participation"), "100");
    await inputs.fill("input-payoffAnchor-value", "0");
    await expect(page.getByTestId("payoff-pays-0")).toHaveText("30.000%");
    await expect(page.getByTestId("max-coupon")).toHaveText("Rows Pay 30.00% · Coupon 30.00% ✓");
    await expect(page.getByTestId("payoff-fill-from-coupon")).toHaveCount(0);
    await expect(page.getByTestId("payoff-kinks")).toHaveText("Kinks, Where A Position Is Needed: 130.000% Sell 1.000 Units · 100.000% Buy 1.000 Units");
    await expect(page.getByTestId("payoff-protection")).toHaveText("100.00%");

    await page.getByTestId("payoff-positions-from-payoff").click();
    await expect(page.getByTestId("positions-chip")).toHaveText("2 Positions");
    await fillTheRest(inputs);
    await inputs.run();
    await expect(page).toHaveURL(/\/summary$/);
    await expect(page.getByTestId("table-summary-headline")).toBeVisible();
  });
});
