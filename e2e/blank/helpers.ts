import { expect, type Page, type TestInfo } from "@playwright/test";

import blankFill from "../../tests/fixtures/blank-valid-fill.json";
import type { InputsPage } from "../pages";

export const FILL = blankFill.fill as Array<[string, string]>;

/** The typed value of a field in the valid fill, by test id. */
export function fillValue(testId: string): string | undefined {
  return FILL.find(([id]) => id === testId)?.[1];
}

/**
 * Checks of input rules and numbers, which do not depend on the browser engine, run once on desktop Chromium;
 * the cross-browser projects run the flows, keyboard and layout checks.
 */
export function chromiumOnly(testInfo: TestInfo) {
  // chromium-writes counts: default/parity.spec.ts runs only there, so otherwise its D3 and D4 checks run nowhere.
  testInfo.skip(!testInfo.project.name.startsWith("chromium"), "Rule and number checks run once, on desktop Chromium.");
}

/** Blank Inputs with the valid fill typed in, except the given test ids. */
export async function fillBlank(inputs: InputsPage, except: string[] = []) {
  await inputs.goto("blank");
  // Rows a count creates cannot be filled while the count is left unpicked, nor a row's fields before its Add button, and a step
  // stays locked until the ones before it are complete.
  const rowsOf = (id: string) => except.includes("input-expiryCount") && id.startsWith("input-expiryDates-");
  for (const [id, value] of FILL.filter(([id]) => !except.includes(id) && !rowsOf(id))) {
    if (except.length) {
      // With a choice left out, later steps stay locked and the rows of an unpicked count never appear.
      const shown = await inputs.page
        .getByTestId(id)
        .waitFor({ state: "attached", timeout: 1_500 })
        .then(() => true)
        .catch(() => false);
      if (!shown || (await inputs.page.locator(`[data-locked] [data-testid="${id}"]`).count())) continue;
    }
    await inputs.fill(id, value);
  }
  await inputs.dialog.dismissAll();
}

/**
 * Blank Inputs with the valid fill typed up to, not including, the given test id: every step before it is complete. The
 * Observation Expiries open only once Product Terms, Payoff Terms and Option Positions are in.
 */
export async function fillBlankUntil(inputs: InputsPage, until: string) {
  await inputs.goto("blank");
  const end = FILL.findIndex(([id]) => id === until);
  if (end < 0) throw new Error(`${until} is not in the fill`);
  for (const [id, value] of FILL.slice(0, end)) await inputs.fill(id, value);
  await inputs.dialog.dismissAll();
}

/** A field's value on the filled page as it is typed: % fields in % points. Every number field the rules name has one. */
export function typedText(inputs: Record<string, unknown>, field: string, percent: boolean): string {
  const path = field.split(".");
  let v: unknown = inputs;
  for (const key of path) v = (v as Record<string, unknown>)?.[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${field} has no number on the filled page`);
  return String(+(percent ? v * 100 : v).toFixed(8));
}

/** Put one field back to its valid fill value. Hedge Strike goes back to following the spot. */
export async function restoreField(page: Page, inputs: InputsPage, testId: string) {
  if (testId === "input-hedgeStrike") {
    await page.getByTestId("input-hedgeStrikeAuto").check();
    return;
  }
  const value = fillValue(testId);
  if (value == null) throw new Error(`No fill value for ${testId}`);
  await inputs.fill(testId, value);
}

/** The items of the validation popup, as "Label: message". */
export async function dialogItems(page: Page): Promise<string[]> {
  return page.getByTestId("desk-dialog-groups").locator("li > span.flex-1").allTextContents().then((t) => t.map((x) => x.trim()));
}

export async function expectNotRun(page: Page) {
  await expect(page.getByTestId("strip-simulation")).toHaveText("Not Run");
  await expect(page).toHaveURL(/\/$/);
}

/** An invalid value never sticks: leaving the field opens a "Reverted" popup and puts the last valid value back. */
export async function expectFlagged(page: Page, testId: string, text: string) {
  const field = page.getByTestId(testId);
  const before = await field.getAttribute("data-value");
  await field.fill(text);
  await field.blur();
  const dialog = page.getByTestId("desk-dialog");
  await expect(dialog, `${testId} = ${text}`).toBeVisible();
  await expect(dialog.locator("#desk-dialog-title")).toHaveText(/ Reverted$/);
  await page.getByTestId("desk-dialog-ok").click();
  await expect(dialog).toHaveCount(0);
  expect(await field.getAttribute("data-value"), `${testId} = ${text}`).toBe(before);
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
}

/**
 * A value that breaks a rule is corrected on leaving the field: the field takes the corrected value, the note under it says
 * what it became, and no popup opens. `expected` is what lib/validation/corrections makes of the value.
 */
export async function expectCorrected(page: Page, testId: string, text: string, expected: { value: number | null; note: string }) {
  const field = page.getByTestId(testId);
  await field.fill(text);
  await field.blur();
  await expect(page.getByTestId(`note-${testId.replace(/^input-/, "")}`), `${testId} = ${text}`).toHaveText(expected.note);
  if (expected.value != null && Number.isFinite(expected.value)) expect(Number(await field.getAttribute("data-value")), `${testId} = ${text}`).toBeCloseTo(expected.value, 9);
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("desk-dialog")).toHaveCount(0);
}

/**
 * A payoff kink with no position is a rule across fields that nothing corrects: 900 ms after it appears, Please Fix This
 * Input names the first such level. Close it so the next step can go on.
 */
/** A kink with no position yet shows under the positions, with no popup: a book is typed one position at a time. */
export async function expectMissingKink(inputs: InputsPage, level: string) {
  await expect(inputs.page.getByTestId("positions-error")).toContainText(`The Payoff Bends At ${level} But No Position Sits There`);
  await expect(inputs.dialog.root).toHaveCount(0);
}

export async function expectAccepted(page: Page, testId: string, text: string) {
  const field = page.getByTestId(testId);
  await field.fill(text);
  await field.blur();
  await expect(field, `${testId} = ${text}`).not.toHaveAttribute("aria-invalid", "true");
}

/** Escape a label for a regular expression. */
export const re = (s: string) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
