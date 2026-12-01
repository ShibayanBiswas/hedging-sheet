import fs from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { PDFParse } from "pdf-parse";

import { MANUAL, MANUAL_TITLE } from "../lib/manual/content";
import { expect, test } from "./fixtures";
import { copyProblems } from "./support/copy";
import { audit } from "./responsive/audit";

/**
 * The Guide page on the Logic Atlas: the same sections as the Guide PDF, a contents that links to each, and a Download PDF button;
 * it follows the copy rules, passes axe, and fits a phone. The Logic Atlas keeps its own Guide PDF download.
 */
test.use({ reducedMotion: "reduce" });

test("the Logic Atlas opens the Guide page, every section in order, the contents linking to each", async ({ page, atlas }) => {
  await page.goto("/");
  await atlas.open();
  await page.getByTestId("open-guide").click();
  await expect(page).toHaveURL(/\/logic-atlas\/guide$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(MANUAL_TITLE);
  await expect(page.getByTestId("nav-logic-atlas")).toHaveAttribute("aria-current", "page");
  const ids = await page.locator("[data-testid^='guide-section-']").evaluateAll((els) => els.map((e) => e.id));
  expect(ids).toEqual(MANUAL.map((s) => s.id));
  for (const s of MANUAL) await expect(page.locator(`#${s.id} h2`)).toHaveText(s.title);
  for (let n = 1; n <= 5; n++) await expect(page.getByTestId(`guide-part-${n}`)).toBeVisible();
  const toc = page.getByRole("navigation", { name: "Guide Contents" }).filter({ visible: true });
  await toc.getByRole("link", { name: "Questions People Ask" }).click();
  await expect(page).toHaveURL(/#questions$/);
  await expect(page.locator("#questions")).toBeInViewport();
  await page.getByTestId("guide-back").click();
  await expect(page).toHaveURL(/\/logic-atlas$/);
});

test("the Guide page follows the copy rules and passes axe", async ({ page }) => {
  await page.goto("/logic-atlas/guide");
  await expect(page.getByTestId("guide-body")).toBeVisible();
  const found = await copyProblems(page, "guide");
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  found.push(...result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `axe ${v.id} · ${v.help} · ${v.nodes[0]?.target.join(" ")}`));
  expect(found, found.join("\n")).toEqual([]);
});

test.describe("the Guide page at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("fits the phone: no sideways scroll, nothing on top of anything, contents folded at the top", async ({ page }) => {
    await page.goto("/logic-atlas/guide");
    await expect(page.getByTestId("guide-body")).toBeVisible();
    // Every card ends inside the window: nothing is cut off at the right.
    const right = await page.locator(".guide-section, .guide-part, .guide-toc--compact").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
    expect(right).toBeLessThanOrEqual(390 - 15);
    const problems = (await audit(page, "guide 390", { touch: true, headingsOneLine: false })).filter((l) => /: R[1236] /.test(l));
    expect(problems, problems.join("\n")).toEqual([]);
    const contents = page.locator("details.guide-toc--compact");
    await expect(contents).toBeVisible();
    await contents.locator("summary").tap();
    await contents.getByRole("link", { name: "Glossary" }).tap();
    await expect(page.locator("#glossary")).toBeInViewport();
  });
});

test("Download PDF on the Guide page saves the Guide with its cover, contents and the wordmark", async ({ page, atlas }) => {
  // Reached through the app, so the page is live before the button is pressed.
  await page.goto("/");
  await atlas.open();
  await page.getByTestId("open-guide").click();
  await expect(page.getByTestId("guide-body")).toBeVisible();
  const [guide] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByTestId("download-guide").click()]);
  expect(guide.suggestedFilename()).toBe("Hedging-Sheet-Guide.pdf");
  const bytes = fs.readFileSync(await guide.path());
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  const { pages } = await parser.getText();
  await parser.destroy();
  expect(pages[0]!.text).toContain(MANUAL_TITLE);
  expect(pages[1]!.text).toContain("Contents");
  expect(pages.length).toBeGreaterThan(20);
  expect(bytes.toString("latin1")).toMatch(/\/Width 1280[\s\S]{0,200}?\/Height 290|\/Height 290[\s\S]{0,200}?\/Width 1280/);
});
