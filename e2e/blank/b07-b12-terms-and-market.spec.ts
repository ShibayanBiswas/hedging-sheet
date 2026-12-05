import type { Page } from "@playwright/test";

import { MOCK_FOVOLT } from "../../lib/test/mocks/volatility";
import { expect, test } from "../fixtures";
import { hook } from "../pipeline/helpers";
import { OUTPUT_TAB_IDS, readCells, schema } from "../support/tables";
import { chromiumOnly, expectMissingKink, expectAccepted, expectCorrected, expectNotRun, fillBlank } from "./helpers";

// Data and rule checks read the settled page; motion is covered by the animation smoke tests.
test.use({ reducedMotion: "reduce" });

const value = async (page: Page, testId: string) => Number(await page.getByTestId(testId).getAttribute("data-value"));
/** A shown number: grouping commas and a % sign removed. */
const num = (text: string | null) => Number((text ?? "").replace(/[,%\s]/g, "").replace(/−/g, "-"));

/** The Pricer headline premium, read from its raw value. */
const pricerPremium = async (page: Page) => Number(await page.locator('[data-testid="table-pricer-headline"] [data-cell$="::Premium In Crore"]').getAttribute("data-value"));

/** Every cell in a row or column called Option Type, on every output tab. */
async function optionTypeCells(page: Page, nav: { go: (id: (typeof OUTPUT_TAB_IDS)[number]) => Promise<void> }): Promise<string[]> {
  const texts: string[] = [];
  for (const tab of OUTPUT_TAB_IDS) {
    await nav.go(tab);
    for (const t of schema.tabs[tab]) {
      await expect(page.getByTestId(`table-${t.id}`)).toBeAttached();
      const cells = await readCells(page, t.id);
      for (const [key, c] of Object.entries(cells)) {
        const [row, col] = key.split("::");
        // Skip labels: the Option Type row label, and the markers of the options table's futures adjustment and total rows.
        // The Product Description's Option Type item describes the whole book; it is checked on its own below.
        const marker = ["Option Type", "Total", "Futures Adjustment For Call Strikes"].includes(c.text);
        const bookSummary = row === "Option Type" && col === "Value";
        if ((row === "Option Type" || col === "Option Type") && !marker && !bookSummary) texts.push(c.text);
      }
    }
  }
  return texts;
}

test.describe("B7 Payoff Terms", () => {
  test.beforeEach(async ({ inputs }) => {
    await fillBlank(inputs);
  });

  test("B7.1 a Spread filled from the Coupon says From Coupon in its cell, and each row shows what it pays", async ({ page }) => {
    await expect(page.getByTestId("payoff-1-participation-status")).toHaveText("From Coupon");
    expect(Number(await page.getByTestId("input-payoffRows-1-participation").getAttribute("data-value"))).toBeCloseTo((1.025 - 0.02) / 0.1, 4);
    expect(num(await page.getByTestId("payoff-pays-0").textContent())).toBeCloseTo(2, 9);
    expect(num(await page.getByTestId("payoff-pays-1").textContent())).toBeCloseTo(100.5, 9);
    expect(num(await page.getByTestId("payoff-pays-2").textContent())).toBeCloseTo(-24, 9);
    await expect(page.getByTestId("max-coupon")).toHaveText("Rows Pay 102.50% · Coupon 102.50% ✓ · Row 2's Participation Is Set From The Coupon");
  });

  test("B7.2 moving a Spread's level moves the participation the Coupon gives it", async ({ page, inputs }) => {
    await inputs.fill("payoffRows-1-upper", "140");
    expect(Number(await page.getByTestId("input-payoffRows-1-participation").getAttribute("data-value"))).toBeCloseTo((1.025 - 0.02) / 0.13, 3);
    await expect(page.getByTestId("max-coupon")).toHaveText("Rows Pay 102.50% · Coupon 102.50% ✓ · Row 2's Participation Is Set From The Coupon");
  });

  test("B7.3 only one Spread takes its participation from the Coupon: no second fill is offered, and a cleared one is asked for at Run", async ({ page, inputs }) => {
    await expect(page.getByTestId("payoff-fill-from-coupon")).toHaveCount(0);
    await inputs.clear("input-payoffRows-0-participation");
    // Row 2 already takes the Coupon's rest, so Row 1 is not offered it. A blank waits for Run, as every blank does: no popup.
    await expect(page.getByTestId("payoff-fill-from-coupon")).toHaveCount(0);
    await page.waitForTimeout(1_500);
    await expect(inputs.dialog.root).toHaveCount(0);
    await inputs.runButton.click();
    await inputs.dialog.expectTitle("Missing Or Invalid Inputs");
    await expect(inputs.dialog.groups).toContainText("Row 1 Participation % is required.");
    await inputs.dialog.close();
    await expect(page.getByTestId("payoff-error-0")).toHaveText("Row 1 Participation % is required.");
    await expectNotRun(page);
  });

  test("B7.4 a participation taken from the Coupon can be typed over, then filled from the Coupon again", async ({ page, inputs }) => {
    await expect(page.getByTestId("input-payoffRows-1-participation")).toHaveValue("1,005.00");
    await inputs.fill("payoffRows-1-participation", "900");
    await expect(page.getByTestId("payoff-1-participation-status")).toHaveCount(0);
    expect(num(await page.getByTestId("payoff-pays-1").textContent())).toBeCloseTo(90, 9);
    await expect(page.getByTestId("max-coupon")).toHaveText("Rows Pay 92.00% · Coupon 102.50% · They Differ");
    await page.getByTestId("payoff-fill-from-coupon").click();
    await expect(page.getByTestId("payoff-1-participation-status")).toHaveText("From Coupon");
    await expect(page.getByTestId("input-payoffRows-1-participation")).toHaveValue("1,005.00");
  });

  test("B7.5 a participation of any sign is kept: zero pays nothing and a negative one is a give-back", async ({ page }) => {
    await expectAccepted(page, "input-payoffRows-0-participation", "0");
    expect(num(await page.getByTestId("payoff-pays-0").textContent())).toBeCloseTo(0, 9);
    await expectAccepted(page, "input-payoffRows-0-participation", "-150");
    expect(num(await page.getByTestId("payoff-pays-0").textContent())).toBeCloseTo(-3, 9);
  });

  test("B7.6 a give-back Spread above the coupon runs once Positions From Payoff puts positions at its two new kinks", async ({ page, inputs, outputs }) => {
    await page.getByTestId("payoff-add-spread").click();
    await inputs.fill("payoffRows-5-lower", "145");
    await inputs.fill("payoffRows-5-upper", "150");
    await inputs.fill("payoffRows-5-participation", "-600");
    expect(num(await page.getByTestId("payoff-pays-5").textContent())).toBeCloseTo(-30, 9);
    await expectMissingKink(inputs, "145%");
    await page.getByTestId("positions-from-payoff").click();
    await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(8);
    await inputs.run();
    await outputs.summary.expectResults();
    const r = (await hook(page)).result!;
    expect(r.structure.strikes.map((x) => x.percent)).toEqual([150, 145, 137, 127, 125, 85, 84, 70]);
    expect(r.structure.payoff.couponReach).toBeCloseTo(1.025, 12);
  });
});

test.describe("B8 Option Type", () => {
  test("B8.1 and B8.2 each position takes its own type, the hedge stays a put, and calls where the payoff wants puts replicate the put book's premium", async ({ page, inputs, nav }, testInfo) => {
    chromiumOnly(testInfo);
    test.setTimeout(300_000);
    await fillBlank(inputs);
    await inputs.run();
    const puts = await optionTypeCells(page, nav);
    expect(puts.length).toBeGreaterThan(3);
    expect(new Set(puts)).toEqual(new Set(["Put"]));
    await nav.go("pricer");
    const putPremium = await pricerPremium(page);

    // Calls at 137%, 127% and 84% leave futures over, so each carries its parity futures leg and prices as its put.
    await nav.go("inputs");
    for (const i of [0, 1, 4]) await inputs.fill(`positions-${i}-type`, "C");
    await inputs.run();
    const calls = await optionTypeCells(page, nav);
    expect(calls.length).toBe(puts.length);
    expect(new Set(calls)).toEqual(new Set(["Call", "Put"]));
    await nav.go("pricer");
    expect(await pricerPremium(page)).toBeCloseTo(putPremium, 6);
    expect((await hook(page)).result!.structure.strikes.filter((x) => x.optionType === "C").every((x) => x.parityFutures)).toBe(true);
    await nav.go("product");
    await expect(page.locator('[data-cell="Option Type::Value"]').first()).toHaveText("Call At Strikes 1, 2 And 5, Put Elsewhere");
  });
});

test.describe("B9 Coupon and solver", () => {
  test("B9.1 a participation that leaves the Coupon's Spread nothing marks the Coupon, and Run raises it just above what the rows pay", async ({ page, inputs, nav }) => {
    await fillBlank(inputs);
    // Spread 1 is 2 points wide: at a Participation of 6,000% it alone pays 120%, past the 102.5% Coupon.
    await inputs.fill("payoffRows-0-participation", "6000");
    await expect(inputs.field("coupon")).toHaveAttribute("aria-invalid", "true");
    await inputs.run();
    await nav.go("inputs");
    await expect(page.getByTestId("note-coupon")).toHaveText("Raised Above What The Other Rows Pay, 120.001%");
    expect(await value(page, "input-coupon")).toBeCloseTo(1.20001, 9);
  });

  test("B9.2 a coupon at the reachable boundary converges with a residual below 1e-9, the 127% position turning to a Sell", async ({ page, inputs }) => {
    await fillBlank(inputs);
    await inputs.fill("coupon", "2.01");
    // Just above the 2% the lower spread pays, the top participation is 0.001: the 127% Put is now sold, its side following the payoff.
    await expect(page.getByTestId("input-positions-1-side")).toHaveAttribute("data-value", "S");
    await inputs.run();
    const r = (await hook(page)).result!;
    expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
    expect(r.structure.strikes[1]!.side).toBe("S");
  });

  test("B9.3 a coupon below what the other rows pay is raised just above it", async ({ page, inputs }) => {
    await fillBlank(inputs);
    await expectCorrected(page, "input-coupon", "1", { value: 0.02001, note: "Raised Above What The Other Rows Pay, 2.001%" });
  });
});

test.describe("B10 What the rows give, and the start level", () => {
  test.beforeEach(async ({ inputs }) => {
    await fillBlank(inputs);
  });

  test("B10.1 protection, the cash part and the 100% loss level follow the rows; a steeper decay meets a 100% loss and Run warns", async ({ page, inputs }) => {
    expect(num(await page.getByTestId("payoff-protection").textContent())).toBeCloseTo(15, 9);
    await expect(page.getByTestId("payoff-loss-level")).toHaveText("Never");
    await expect(page.getByTestId("payoff-residual")).toHaveCount(0);
    // A Slope of 200% below 85%, less 100% below 70%: the loss reaches 100% at 24% of the start level.
    await inputs.fill("payoffRows-3-slope", "200");
    expect(num(await page.getByTestId("payoff-loss-level").textContent())).toBeCloseTo(24, 6);
    await inputs.runButton.click();
    await inputs.dialog.expectTitle("Loss Reaches 100% Before A 90% Fall");
  });

  test("B10.2 a start level uplift of zero is accepted and a negative one is raised to 0%", async ({ page, inputs }) => {
    await inputs.fill("startLevelUplift", "0");
    await expect(inputs.field("startLevelUplift")).not.toHaveAttribute("aria-invalid", "true");
    await expectCorrected(page, "input-startLevelUplift", "-1", { value: 0, note: "Raised To The Minimum, 0.000%" });
  });

  test("B10.3 the start level rounds down and adds an offset, as QUOTIENT(spot, 100) × 100 + 100", async ({ page, inputs }) => {
    await inputs.fill("startLevelUplift", "0");
    await inputs.fill("startLevelDirection", "down");
    await inputs.fill("startLevelOffset", "100");
    await expect(page.getByTestId("start-level")).toHaveText("76,900");
    // Each position's rupee strike moves with it: 137% of 76,900.
    await expect(inputs.field("positions-0-level")).toHaveValue("105,353");
  });
});

test.describe("B11 Volatility", () => {
  test("B11.1 to B11.3 NSE FOVOLT fills both volatilities once the underlying and date are in; editing either moves the other and tags the card Edited", async ({ page, inputs }) => {
    // Volatility is step 7, open once the expiries are in. Every field but the volatility is typed, so the fetched figure stands.
    await fillBlank(inputs, ["input-dailyVol"]);
    await expect(page.getByTestId("daily-vol-status")).toHaveText("Fetched");
    await expect(page.getByTestId("vol-source-note")).toHaveText("NSE FOVOLT · 27-Oct-2026");
    const daily = await value(page, "input-dailyVol");
    expect(daily).toBeCloseTo(MOCK_FOVOLT.Sensex, 12);
    expect(Math.abs((await value(page, "input-annualVol")) - daily * Math.sqrt(365))).toBeLessThan(1e-9);
    await inputs.fill("annualVol", "20");
    expect(Math.abs((await value(page, "input-dailyVol")) - 0.2 / Math.sqrt(365))).toBeLessThan(1e-12);
    await expect(page.getByTestId("daily-vol-status")).toHaveText("Edited");
    await inputs.fill("dailyVol", "1");
    expect(Math.abs((await value(page, "input-annualVol")) - 0.01 * Math.sqrt(365))).toBeLessThan(1e-12);
    await expect(page.getByTestId("daily-vol-status")).toHaveText("Edited");
  });

  test("B11.4 the Day 1 fair volatility and a leg volatility override flow into the outputs", async ({ page, inputs, outputs }) => {
    await fillBlank(inputs);
    await inputs.run();
    await outputs.pricer.open();
    const premiumBefore = await pricerPremium(page);

    await outputs.vegaHedge.open();
    await outputs.vegaHedge.hedgeVolOverride.fill("25");
    await outputs.vegaHedge.hedgeVolOverride.blur();
    await page.getByTestId("run-simulation-compact").click();
    await inputs.dialog.dismissAll(3_000);
    await expect(page.locator('[data-cell$="::Fair Volatility"]').first()).toHaveAttribute("data-value", "0.25");

    await outputs.pricer.open();
    await outputs.pricer.gridCell(0).fill("30");
    await outputs.pricer.gridCell(0).blur();
    await page.getByTestId("run-simulation-compact").click();
    await inputs.dialog.dismissAll(3_000);
    await expect(page.locator('[data-testid="table-pricer-legs"] [data-cell^="Volatility::"][data-value]').first()).toHaveAttribute("data-value", "0.3");
    expect(await pricerPremium(page)).not.toBeCloseTo(premiumBefore, 6);
  });
});

test.describe("B12 Fetch buttons", () => {
  test("B12.1 Fetch Live Spot fills the spot and nothing else", async ({ page, inputs }) => {
    await inputs.goto("blank");
    await inputs.fill("underlying", "Sensex");
    await page.getByTestId("fetch-live-spot").click();
    await expect(inputs.field("spot")).toHaveValue("76,835.78");
    for (const id of ["valuationDate", "coupon", "nbfcRate", "dailyVol", "notionalCr", "tenorDays"]) await expect(inputs.field(id)).toHaveValue("");
  });

  test("B12.2 a failed fetch opens an error popup and the spot stays empty", async ({ page, inputs }) => {
    await inputs.goto("blank");
    await inputs.fill("underlying", "Sensex");
    await page.route("**/api/market/levels", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Yahoo is down" }) }));
    await page.getByTestId("fetch-live-spot").click();
    await inputs.dialog.expectTitle("Fetch Failed");
    await inputs.dialog.close();
    await expect(inputs.field("spot")).toHaveValue("");
  });
});
