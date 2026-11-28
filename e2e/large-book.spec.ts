import type { HedgingResult } from "../lib/engine/types";
import { chromiumOnly, FILL } from "./blank/helpers";
import { expect, test } from "./fixtures";
import { hook } from "./pipeline/helpers";

test.use({ reducedMotion: "reduce" });

const POSITIONS = 30;
const EXPIRIES = 36;

/**
 * Any size: a book of 30 typed positions, Puts and Calls bought and sold, over 36 monthly expiries, typed into Blank Inputs
 * with no payoff rows. It runs, prices every leg, and the Pricer's leg grid of 1,080 columns renders the columns in view and
 * scrolls sideways.
 */
test("Blank Inputs: 30 positions by 36 monthly expiries build, run, and the leg grid scrolls", async ({ page, inputs, nav }, testInfo) => {
  chromiumOnly(testInfo);
  test.setTimeout(300_000);
  await inputs.goto("blank");
  // Steps 1 and 2 from the valid fill, with no Coupon: a book of typed positions needs none.
  const head = FILL.slice(0, FILL.findIndex(([id]) => id === "payoff-add-spread")).filter(([id]) => id !== "input-coupon");
  for (const [id, value] of head) await inputs.fill(id, value);

  // Option Positions by Bulk Edit: levels 70% to 157%, Puts below 100% and Calls from it, alternately bought and sold.
  const lines = Array.from({ length: POSITIONS }, (_, i) => [70 + 3 * i, 70 + 3 * i < 100 ? "Put" : "Call", i % 2 ? "Sell" : "Buy", (0.05 + i / 100).toFixed(2)].join("\t"));
  await page.getByTestId("positions-bulk").click();
  await page.getByTestId("bulk-positions-text").fill(lines.join("\n"));
  await expect(page.getByTestId("bulk-positions-preview")).toBeVisible();
  await page.getByTestId("bulk-positions-apply").click();
  await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(POSITIONS);

  // 36 expiries, a month apart from January 2027.
  await inputs.fill("input-expiryCount", String(EXPIRIES));
  await expect(page.locator('[data-testid^="input-expiryDates-"]')).toHaveCount(EXPIRIES);
  await inputs.fill("input-expiryDates-0", "2027-01-28");
  await page.getByTestId("expiries-monthly").click();
  await expect(page.getByTestId(`input-expiryDates-${EXPIRIES - 1}`)).toHaveValue("27-Dec-2029");

  const tail = FILL.slice(FILL.findIndex(([id]) => id === "input-nbfcRate"));
  for (const [id, value] of tail) await inputs.fill(id, value);
  await inputs.run();

  const r = (await hook(page)).result as HedgingResult;
  expect(r.structure.strikes).toHaveLength(POSITIONS);
  expect(r.structure.payoff.bookOnly).toBe(true);
  expect(r.pricer.legs).toHaveLength(POSITIONS * EXPIRIES);
  expect(Math.abs(r.diagnostics.goalSeekResidual)).toBeLessThan(1e-9);
  expect(r.pricer.legs.every((l) => Number.isFinite(l.optionValue) && Number.isFinite(l.deltaContracts))).toBe(true);

  await nav.go("pricer");
  const grid = page.getByTestId("table-pricer-legs");
  await expect(grid.locator("table")).toHaveAttribute("data-windowed", "true");
  await expect(grid).toContainText(`${(POSITIONS * EXPIRIES).toLocaleString("en-IN")} columns: scroll sideways`);
  // Only the columns in view render: the first leg's band, not the last's, until the grid scrolls to its end.
  const region = grid.getByRole("region");
  const bands = grid.locator(".hs-group-row th.hs-strike-band");
  expect(await grid.locator(".hs-head-row th").count()).toBeLessThan(80);
  await expect(bands.first()).toContainText("Leg 1 ·");
  await expect(bands.filter({ hasText: `Leg ${POSITIONS} ·` })).toHaveCount(0);
  await region.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await expect(bands.filter({ hasText: `Leg ${POSITIONS} ·` })).toHaveCount(1);
  await expect(bands.filter({ hasText: "Leg 1 ·" })).toHaveCount(0);
  expect(await grid.locator(".hs-head-row th").count()).toBeLessThan(80);
});
