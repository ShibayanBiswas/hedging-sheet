import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { FIELD_HELP, GROUP_HELP, HELP_LABELS } from "../lib/manual/field-help";
import { expect, test } from "./fixtures";
import { copyProblems } from "./support/copy";

/**
 * The "i" beside every field, column and step of the Inputs page and the Reference Prices on Market Data: it opens the field's
 * plain-language help with a click, a tap, Enter or Space; Escape, the close button or a press outside closes it with focus back on
 * the "i"; one is open at a time; it stays inside a 390 px window; and it passes axe and the desk's copy rules while open.
 */
test.use({ reducedMotion: "reduce" });

const popover = (page: Page) => page.getByRole("dialog");

/** The open popover's box against the window. */
const insideWindow = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".info-pop")!;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight, scroll: el.scrollHeight > el.clientHeight + 1 };
  });

test.describe("Info popovers on Inputs", () => {
  test("every field label, every table column and every step has its i", async ({ page, inputs }) => {
    await inputs.goto();
    const missing = await page.evaluate(() => {
      const out: string[] = [];
      for (const label of document.querySelectorAll<HTMLElement>("main label.field-label")) {
        const tip = label.parentElement?.querySelector(":scope > button.field-tip");
        if (!tip) out.push(`field ${label.textContent}`);
      }
      for (const head of document.querySelectorAll<HTMLElement>("main [role=columnheader]")) if (!head.querySelector("button.field-tip")) out.push(`column ${head.textContent}`);
      for (const group of document.querySelectorAll<HTMLElement>("main section[id^='group-']")) if (!group.querySelector(":scope > header h2 button.field-tip")) out.push(`step ${group.id}`);
      return out;
    });
    expect(missing).toEqual([]);
    for (let step = 1; step <= 8; step++) await expect(page.getByTestId(`info-group-${step}`)).toHaveAccessibleName(`About ${GROUP_HELP[step]!.title}`);
    expect(await page.locator("main button.field-tip").count()).toBeGreaterThan(65);
  });

  test("a click opens the field's help as the Guide writes it; Escape closes it and focus goes back", async ({ page, inputs }) => {
    await inputs.goto();
    const button = page.getByTestId("info-coupon");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    const d = popover(page);
    await expect(d).toBeVisible();
    await expect(d).toHaveAccessibleName("Coupon");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    expect(await button.getAttribute("aria-controls")).toBe(await d.getAttribute("id"));
    for (const [part, label] of Object.entries(HELP_LABELS)) {
      const text = (FIELD_HELP.coupon as Record<string, string | undefined>)[part];
      if (!text) continue;
      await expect(d).toContainText(label);
      await expect(d).toContainText(text);
    }
    await expect(d).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(d).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("the keyboard alone: Tab to the i, Enter or Space opens it, Tab stays inside, Escape closes it", async ({ page, inputs }) => {
    await inputs.goto();
    await inputs.field("notionalCr").focus();
    await page.keyboard.press("Tab");
    const tenor = page.getByTestId("info-tenorDays");
    await expect(tenor).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(popover(page)).toHaveAccessibleName("Tenor In Days");
    await page.keyboard.press("Tab");
    await expect(popover(page).getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(popover(page).getByRole("link", { name: "Read More In The Guide" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(popover(page).getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(popover(page)).toHaveCount(0);
    await expect(tenor).toBeFocused();
    await page.keyboard.press("Space");
    await expect(popover(page)).toHaveAccessibleName("Tenor In Days");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(popover(page)).toHaveCount(0);
    await expect(tenor).toBeFocused();
  });

  test("one at a time, and a press outside closes it", async ({ page, inputs }) => {
    await inputs.goto();
    await page.getByTestId("info-notionalCr").click();
    await expect(popover(page)).toHaveAccessibleName("Notional In Crore");
    await page.getByTestId("info-group-2").click();
    await expect(popover(page)).toHaveCount(1);
    await expect(popover(page)).toHaveAccessibleName("Product Terms");
    await expect(popover(page)).toContainText(GROUP_HELP[2]!.summary[0]);
    await expect(page.getByTestId("info-notionalCr")).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("heading", { name: "Inputs", level: 1 }).click();
    await expect(popover(page)).toHaveCount(0);
  });

  test("shows what the field holds on this product: the Hedge Option Expiry's median rule", async ({ page, inputs }) => {
    await inputs.goto();
    await page.getByTestId("info-hedgeExpiryIndex").click();
    await expect(page.getByTestId("info-hedgeExpiryIndex-popover-now")).toHaveText("On This Product The Median Expiry Unless Picked");
  });

  test("Read More In The Guide opens the field's card on the Guide page", async ({ page, inputs }) => {
    await inputs.goto();
    await page.getByTestId("info-nbfcRate").click();
    await page.getByTestId("info-nbfcRate-popover-guide").click();
    await expect(page).toHaveURL(/\/logic-atlas\/guide#field-nbfcRate$/);
    const card = page.getByTestId("guide-field-nbfcRate");
    await expect(card).toBeInViewport();
    await expect(card).toContainText(FIELD_HELP.nbfcRate.what);
  });

  test("passes axe and the copy rules with a field's help, a column's help and a step's help open", async ({ page, inputs }) => {
    await inputs.goto();
    const found: string[] = [];
    for (const id of ["info-coupon", "info-strike", "info-group-5"]) {
      await page.getByTestId(id).click();
      await expect(popover(page)).toBeVisible();
      await page.waitForTimeout(250);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      found.push(...result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${id}: ${v.id} · ${v.help} · ${v.nodes[0]?.target.join(" ")}`));
      found.push(...(await copyProblems(page, id)));
      await page.keyboard.press("Escape");
    }
    expect(found, found.join("\n")).toEqual([]);
  });
});

test.describe("Info popovers at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("open with a tap, sit inside the window, and the i is a 44 px target", async ({ page, inputs }) => {
    await inputs.goto();
    for (const id of ["info-group-1", "info-valuationDate", "info-startLevelOffsetBefore", "info-expiryDate-5", "info-bidOffer", "info-amount", "info-rateCapRule"]) {
      const button = page.getByTestId(id);
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      expect(box.width, id).toBeGreaterThanOrEqual(43.5);
      expect(box.height, id).toBeGreaterThanOrEqual(43.5);
      await button.tap();
      await expect(popover(page), id).toBeVisible();
      const r = await insideWindow(page);
      expect(r.left, id).toBeGreaterThanOrEqual(7.5);
      expect(r.right, id).toBeLessThanOrEqual(r.vw - 7.5);
      expect(r.top, id).toBeGreaterThanOrEqual(7.5);
      expect(r.bottom, id).toBeLessThanOrEqual(r.vh - 7.5);
      await popover(page).getByRole("button", { name: "Close" }).tap();
      await expect(popover(page)).toHaveCount(0);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test("the Reference Prices on Market Data carry the same help", async ({ page, inputs, nav }) => {
  await inputs.goto();
  await nav.go("market-data");
  for (const u of ["Nifty", "Sensex"]) {
    await page.getByTestId(`info-referencePrice-${u}`).click();
    await expect(popover(page)).toHaveAccessibleName(`Reference ${u} Price`);
    await expect(popover(page)).toContainText(FIELD_HELP.referencePrice.what);
    await page.keyboard.press("Escape");
  }
});
