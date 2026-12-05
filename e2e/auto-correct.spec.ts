import { expect, test } from "./fixtures";
import { hook } from "./pipeline/helpers";
import { expectMissingKink, expectCorrected } from "./blank/helpers";

// Data and rule checks read the settled page; motion is covered by the animation smoke tests.
test.use({ reducedMotion: "reduce" });

/** Default Values at the mock close: positions 137, 127, 125, 85, 84, 70, expiries 28-Mar-2030 to 31-Jul-2031. */
test.describe("Auto-correct in Default Values", () => {
  test("a bad value in every group is corrected with a note, no popup opens, and Run goes straight through", async ({ page, inputs, nav, outputs }) => {
    test.setTimeout(240_000);
    await inputs.goto();
    await page.waitForLoadState("networkidle");

    await inputs.fill("input-valuationDate", "2026-12-01");
    await expect(inputs.field("valuationDate")).toHaveValue("28-Oct-2026");
    await expect(page.getByTestId("note-valuationDate")).toHaveText("Moved To Today, 28-Oct-2026");
    await expectCorrected(page, "input-spot", "-74000", { value: 74000, note: "Made Positive, 74,000.00" });
    await expectCorrected(page, "input-hedgeStrike", "74444", { value: 74400, note: "Rounded To The Nearest 100, 74,400" });

    await expectCorrected(page, "input-tenorDays", "-1940", { value: 1940, note: "Made Positive, 1,940" });

    await expectCorrected(page, "input-payoffRows-0-upper", "120", { value: 126, note: "Raised Above Lower, 126.000%" });
    // Spread 1 now pays 1%, so the Coupon's Spread takes 1,015%. The payoff bends at 126%, where no position sits: that shows
    // under the positions, with no popup; Positions From Payoff puts one there.
    await expect(page.getByTestId("input-payoffRows-1-participation")).toHaveValue("1,015.00");
    await expectMissingKink(inputs, "126%");
    await page.getByTestId("positions-from-payoff").click();
    await expectCorrected(page, "input-positions-0-percent", "-137", { value: 137, note: "Made Positive, 137.000%" });

    await inputs.fill("input-expiryDates-3", "2030-05-05");
    await expect(inputs.field("expiryDates-3")).toHaveValue("31-Oct-2030");
    await expect(page.getByTestId("expiry-note-3")).toHaveText("Moved After Expiry 3, 31-Oct-2030");

    await expectCorrected(page, "input-nbfcRate", "120", { value: 1, note: "Lowered To The Maximum, 100.000%" });
    await expectCorrected(page, "input-dailyVol", "15", { value: 0.1, note: "Lowered To The Maximum, 10.000%" });
    await expectCorrected(page, "input-stressDays", "2.6", { value: 3, note: "Rounded To A Whole Number, 3" });

    // A note stays while other fields are edited, and goes when its own field is.
    await inputs.fill("input-stressSigmas", "5");
    await expect(page.getByTestId("note-stressDays")).toHaveText("Rounded To A Whole Number, 3");
    await inputs.fill("input-stressDays", "2");
    await expect(page.getByTestId("note-stressDays")).toHaveCount(0);

    await expect(inputs.runButton).toBeEnabled();
    await inputs.run();
    await outputs.summary.expectResults();
    const r = (await hook(page)).result!;
    expect(r.structure.strikes.map((s) => s.percent)).toEqual([137, 127, 126, 125, 85, 84, 70]);
    expect(r.inputs.expiryDates[3]).toBe("2030-10-31");
    await nav.go("inputs");
    // Positions From Payoff cleared the row notes with the positions it replaced; the later position note stays.
    await expect(page.getByTestId("note-positions-0-percent")).toHaveText("Made Positive, 137.000%");
    await expect(page.getByTestId("note-tenorDays")).toHaveText("Made Positive, 1,940");
  });

  test("a book of typed positions and no payoff rows: a position's Strike % and Quantity are corrected, the Level In Points through the Strike %", async ({ page, inputs }) => {
    await inputs.goto();
    // G0's rows out, and its positions down to two: each takes a typed quantity with the Override.
    for (let i = 0; i < 5; i++) await page.getByTestId("payoff-remove-0").click();
    await expect(page.getByTestId("payoff-empty")).toBeVisible();
    for (let i = 0; i < 4; i++) await page.getByTestId("positions-remove-2").click();
    await inputs.fill("input-positions-0-type", "C");
    for (const i of [0, 1]) {
      await inputs.fill(`input-positions-${i}-override`, "true");
      await inputs.fill(`input-positions-${i}-side`, "S");
    }
    await expectCorrected(page, "input-positions-0-percent", "0", { value: 100, note: "Set To The Default, 100.000%" });
    await expectCorrected(page, "input-positions-1-quantity", "-3", { value: 3, note: "Made Positive, 3.00" });
    // A level in points of zero is a Strike % of zero, which takes the default 100%; the note sits on the row.
    await inputs.fill("input-positions-1-level", "0");
    await expect(page.getByTestId("input-positions-1-percent")).toHaveAttribute("data-value", "100");
    await expect(page.getByTestId("note-positions-1-percent")).toHaveText("Set To The Default, 100.000%");
    // No payoff rules apply: the positions may repeat a level.
    await expect(inputs.dialog.root).toHaveCount(0);
    await inputs.run();
    const r = (await hook(page)).result!;
    expect(r.structure.strikes.map((s) => `${s.percent} ${s.optionType} ${s.side} ${s.units}`)).toEqual(["100 C S -1", "100 P S -3"]);
  });

  test("switching mode and reloading clear every note; Blank Inputs stay blank", async ({ page, inputs }) => {
    await inputs.goto();
    await inputs.fill("input-nbfcRate", "150");
    await expect(page.getByTestId("note-nbfcRate")).toHaveText("Lowered To The Maximum, 100.000%");
    await inputs.setMode("blank");
    await expect(page.locator('[data-testid^="note-"]')).toHaveCount(0);
    await expect(inputs.field("valuationDate")).toHaveValue("");
    await expect(inputs.field("spot")).toHaveValue("");
    // In Blank Inputs a correction falls back on the Default Values value without filling anything else.
    await inputs.fill("input-underlying", "Sensex");
    await inputs.fill("input-valuationDate", "2026-12-01");
    await expect(page.getByTestId("note-valuationDate")).toHaveText("Moved To Today, 28-Oct-2026");
    await expect(inputs.field("spot")).toHaveValue("");
    await inputs.setMode("default");
    await expect(page.locator('[data-testid^="note-"]')).toHaveCount(0);
    await inputs.fill("input-coupon", "0");
    await expect(page.getByTestId("note-coupon")).toHaveText("Raised Above What The Other Rows Pay, 2.001%");
    await page.reload();
    await expect(inputs.heading).toBeVisible();
    await expect(inputs.field("spot")).not.toHaveValue("", { timeout: 30_000 });
    await expect(page.locator('[data-testid^="note-"]')).toHaveCount(0);
    await expect(page.getByTestId("mode-default")).toHaveAttribute("aria-selected", "true");
  });
});
