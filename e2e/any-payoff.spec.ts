import fs from "node:fs";

import { PDFParse } from "pdf-parse";

import { expect, test } from "./fixtures";
import { hook } from "./pipeline/helpers";

/**
 * The owner's asks of 29 Nov 2026 on the built app: the new step order, the owner's Payoff Terms panel recomputing on every edit,
 * the desk-side Reference Price with its reset and no write anywhere, the Guide PDF, and the Logic Atlas scrolling sideways.
 */
test.use({ reducedMotion: "reduce" });

const KINKS = /137(\.0+)?% Sell 10\.050* Units · 127(\.0+)?% Buy 9\.050* Units · 125(\.0+)?% Buy 1(\.0+)? Units · 85(\.0+)?% Sell 25\.60* Units · 84(\.0+)?% Buy 24(\.0+)? Units · 70(\.0+)?% Buy 1(\.0+)? Units$/;

test.describe("Any payoff: the 29 Nov round", () => {
  test("the steps run Underlying, Product Terms, Expiries, Positions, then Payoff Terms and the rest", async ({ page, inputs }) => {
    await inputs.goto();
    const titles = await page.locator('[data-testid^="group-"] > header h2').allTextContents();
    expect(titles.map((t) => t.trim())).toEqual([
      "1Underlying And Market",
      "2Product Terms",
      "3Observation Expiries",
      "4Option Positions",
      "5Payoff Terms",
      "6Rates",
      "7Volatility",
      "8Margin And Desk Terms",
    ]);
    await expect(page.getByTestId("input-productName")).toHaveValue("Structured Product");
    await expect(page.getByTestId("input-productName")).toHaveAttribute("placeholder", "Eg Structured Product");
    await expect(page.locator("main")).not.toContainText("Such As Accelerator");
  });

  test("the owner's panel, and every edit recomputes it with no button", async ({ page, inputs }) => {
    await inputs.goto();
    await expect(page.getByTestId("payoff-cash")).toHaveText(/^102\.50*%$/);
    await expect(page.getByTestId("payoff-range")).toHaveText(/^102\.50*% · -90\.00*%$/);
    await expect(page.getByTestId("payoff-protection")).toHaveText(/^15\.00*%$/);
    await expect(page.getByTestId("payoff-loss-level")).toHaveText("Never");
    // No futures are left over, so no warning shows.
    await expect(page.getByTestId("payoff-residual")).toHaveCount(0);
    await expect(page.getByTestId("payoff-kinks")).toHaveText(new RegExp(`^Kinks, Where A Position Is Needed: ${KINKS.source}`));

    // A level: the Spread taking the Coupon now runs to 147%.
    await inputs.fill("input-payoffRows-1-upper", "147");
    await expect(page.getByTestId("payoff-kinks")).toContainText(/147(\.0+)?% Sell 5\.0250*/);
    await inputs.fill("input-payoffRows-1-upper", "137");
    // A participation, a slope and a jump, typed in %.
    await inputs.fill("input-payoffRows-0-participation", "200");
    await expect(page.getByTestId("payoff-kinks")).toContainText(/125(\.0+)?% Buy 2(\.0+)? /);
    await inputs.fill("input-payoffRows-0-participation", "100");
    await inputs.fill("input-payoffRows-3-slope", "120");
    await expect(page.getByTestId("payoff-range")).toHaveText(/· -56\.00*%$/);
    await inputs.fill("input-payoffRows-3-slope", "160");
    await inputs.fill("input-payoffRows-2-size", "12");
    await expect(page.getByTestId("payoff-kinks")).toContainText(/84(\.0+)?% Buy 12(\.0+)?/);
    await inputs.fill("input-payoffRows-2-size", "24");
    // The anchor and the Coupon.
    await inputs.fill("input-payoffAnchor-value", "5");
    await expect(page.getByTestId("payoff-kinks")).toContainText(/137(\.0+)?% Sell 9\.550*/);
    await inputs.fill("input-payoffAnchor-value", "0");
    await inputs.fill("input-coupon", "110");
    await expect(page.getByTestId("payoff-cash")).toHaveText(/^110\.00*%$/);
    await inputs.fill("input-coupon", "102.5");
    await expect(page.getByTestId("payoff-kinks")).toHaveText(new RegExp(KINKS.source));
    // A row's kind: Row 1 as a Slope of the same range pays the same, so the kinks stay.
    await page.getByTestId("payoff-kind-0").selectOption("slope");
    await expect(page.getByTestId("payoff-kind-0")).toHaveValue("slope");
    await expect(page.getByTestId("payoff-kinks")).toHaveText(new RegExp(KINKS.source));
    // Reorder, remove and add rows.
    await page.getByTestId("payoff-up-4").click();
    await expect(page.getByTestId("input-payoffRows-3-slope")).toHaveAttribute("data-value", "-1");
    await expect(page.getByTestId("payoff-kinks")).toHaveText(new RegExp(KINKS.source));
    await page.getByTestId("payoff-remove-3").click();
    await expect(page.getByTestId("payoff-kinks")).not.toContainText(/70(\.0+)?% Buy/);
    await page.getByTestId("payoff-add-slope").click();
    await expect(page.locator('[data-testid^="payoff-row-"]')).toHaveCount(5);
    // The tenor and the expiry count recompute what they show: the maturity check and the expiry cards.
    await inputs.fill("input-expiryCount", "8");
    await expect(page.locator('[data-testid^="expiry-card-"]')).toHaveCount(8);
    // A bad entry is corrected inline with a note.
    await inputs.fill("input-payoffRows-1-upper", "120");
    await expect(page.getByTestId("note-payoffRows-1-upper")).toHaveText(/^Raised Above Lower, /);
    await expect(inputs.dialog.root).toHaveCount(0);
  });

  test("the Reference Price is the desk's own: Edited, priced, reset, and nothing is written", async ({ page, inputs, nav }) => {
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" && r.url().includes("/api/")) writes.push(`${r.method()} ${new URL(r.url()).pathname}`);
    });
    await inputs.goto();
    await nav.go("market-data");
    const field = page.getByTestId("reference-price-Sensex");
    // The test surface carries its own Reference Prices, so they are the surface's, not Yahoo's.
    await expect(page.getByTestId("reference-price-Sensex-status")).toHaveText("From The Surface");
    await expect(page.getByTestId("reference-price-Sensex-reset")).toBeDisabled();
    const marked = Number(await field.getAttribute("data-value"));
    expect(marked).toBeGreaterThan(0);
    await field.fill("80000");
    await field.blur();
    await expect(page.getByTestId("reference-price-Sensex-status")).toHaveText("Edited");
    await expect(page.getByTestId("reference-price-Sensex-source")).toHaveText(/^From The Surface [\d,]+\.\d\d$/);
    await expect(page.locator('[data-testid="table-market-headline"]')).toContainText("80,000");
    await nav.go("inputs");
    await inputs.run();
    expect((await hook(page)).inputs.referencePriceOverrides).toEqual({ Sensex: 80000 });
    await nav.go("market-data");
    await page.getByTestId("reference-price-Sensex-reset").click();
    await expect(page.getByTestId("reference-price-Sensex-status")).toHaveText("From The Surface");
    expect(Number(await field.getAttribute("data-value"))).toBeCloseTo(marked, 6);
    expect((await hook(page)).inputs.referencePriceOverrides).toBeUndefined();
    expect(writes).toEqual([]);
  });

  test("the Guide downloads the manual as a PDF", async ({ page, atlas }) => {
    await page.goto("/");
    await atlas.open();
    const [guide] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-guide").click()]);
    expect(guide.suggestedFilename()).toBe("Hedging-Sheet-Guide.pdf");
    const parser = new PDFParse({ data: new Uint8Array(fs.readFileSync(await guide.path())) });
    const { text } = await parser.getText();
    await parser.destroy();
    const flat = text.replace(/\s+/g, " ");
    for (const t of ["Hedging Sheet Guide", "What Can And Cannot Be Replicated", "From Payoff Rows To Option Positions", "137% Sell 10.05"]) expect(flat).toContain(t);
  });

  test("the Logic Atlas scrolls sideways at a narrow width, with nothing clipped", async ({ page, atlas }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/");
    await atlas.open();
    const box = page.getByTestId("atlas-scroll-flows");
    const m = await box.evaluate((el) => ({ overflow: getComputedStyle(el).overflowX, scroll: el.scrollWidth, client: el.clientWidth }));
    expect(m.overflow).toBe("auto");
    expect(m.scroll).toBeGreaterThan(m.client);
    await box.evaluate((el) => (el.scrollLeft = 200));
    expect(await box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    // The page itself does not scroll sideways: only the section does.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    // No card's text runs past its card.
    const spills = await page.locator(".atlas-card").evaluateAll((cards) =>
      cards.flatMap((c) => {
        const r = c.getBoundingClientRect();
        return [...c.querySelectorAll("p, dd, dt, h3, a, span")].filter((e) => e.getBoundingClientRect().right > r.right + 1).map((e) => (e.textContent ?? "").slice(0, 30));
      }),
    );
    expect(spills).toEqual([]);
  });
});
