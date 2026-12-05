import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { close, readCells } from "./support/tables";

// Rules and layout read the settled page; motion is covered by the animation smoke tests.
test.use({ reducedMotion: "reduce" });

const OUTPUT_PAGES = ["summary", "pricer", "product", "vega-hedge", "margin"] as const;
const digits = (s: string) => s.replace(/[^\d]/g, "");

async function strikeState(page: Page) {
  const read = (suffix: string) =>
    page.locator(`[data-testid^="input-positions-"][data-testid$="-${suffix}"]`).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  return { percents: await read("percent"), levels: (await read("level")).map(digits) };
}

/** Headline Premium and Inbuilt, and the client return at 0%, as rendered after a run. */
async function readRun(page: Page, nav: { go: (id: "pricer" | "product") => Promise<void> }) {
  await nav.go("pricer");
  const head = await readCells(page, "pricer-headline");
  const premium = Object.entries(head).find(([k]) => k.endsWith("::Premium In Crore"))![1].value!;
  const inbuilt = Object.entries(head).find(([k]) => k.endsWith("::Actual Inbuilt"))![1].value!;
  await nav.go("product");
  const zero = await page.locator('[data-testid="table-pd-payoff"] [data-cell="0.00%::Client Return"]').textContent();
  return { premium, inbuilt, zero: zero?.trim() };
}

test.describe("Positions, payoff rows and per position option type", () => {
  test("S1 position rows fill at least 95% of their group at 1440 and 390 px", async ({ page, inputs }) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await inputs.goto();
      const ratios = await page.locator("#group-4").evaluate((section) => {
        const inner = section.getBoundingClientRect().width - parseFloat(getComputedStyle(section).paddingLeft) - parseFloat(getComputedStyle(section).paddingRight);
        return Array.from(section.querySelectorAll<HTMLElement>('[data-testid^="position-row-"]')).map((row) => row.getBoundingClientRect().width / inner);
      });
      expect(ratios.length, `position rows at ${width}`).toBe(6);
      for (const r of ratios) expect(r, `position rows at ${width}`).toBeGreaterThanOrEqual(0.95);
    }
  });

  test("S2 typing 92,625 in Level In Points makes Strike % read 125.000 at a start of 74,100", async ({ inputs }) => {
    await inputs.goto();
    await inputs.fill("spot", "73598.67");
    await inputs.fill("positions-2-percent", "126");
    await inputs.fill("positions-2-level", "92625");
    await expect(inputs.field("positions-2-percent")).toHaveValue("125.000");
  });

  test("S3 spot 80,000 makes Position 1's level read 110,285", async ({ inputs }) => {
    await inputs.goto();
    await inputs.fill("spot", "80000");
    await expect.poll(async () => digits(await inputs.field("positions-0-level").inputValue())).toBe("110285");
  });

  test("S4 a Nifty refetch moves every position's level and keeps every Strike %", async ({ page, inputs }) => {
    await inputs.goto();
    const before = await strikeState(page);
    const sensexSpot = await inputs.field("spot").inputValue();
    await inputs.fill("underlying", "Nifty");
    await inputs.dialog.dismissAll(3_000);
    await expect(inputs.field("spot")).not.toHaveValue(sensexSpot, { timeout: 30_000 });
    await expect(inputs.field("spot")).not.toHaveValue("", { timeout: 30_000 });
    await expect.poll(async () => (await strikeState(page)).levels.every((l, i) => l !== before.levels[i])).toBe(true);
    expect((await strikeState(page)).percents).toEqual(before.percents);
  });

  test("S5 Spread 1 up to 128 and Spread 2 from 128 make Spread 1 pay 3.000% and Spread 2's participation 1,105.56%", async ({ page, inputs }) => {
    await inputs.goto();
    await inputs.fill("payoffRows-0-upper", "128");
    await inputs.fill("payoffRows-1-lower", "128");
    await expect(page.getByTestId("payoff-pays-0")).toHaveText("3.000%");
    await expect(page.getByTestId("input-payoffRows-1-participation")).toHaveValue("1,105.56");
    await expect(page.getByTestId("max-coupon")).toContainText("102.50%");
  });

  test("S6 a Spread 1 participation of 60, which pays 120.00% against the 102.50% Coupon, marks the Coupon and Run stays on", async ({ page, inputs }) => {
    await inputs.goto();
    await inputs.fill("payoffRows-0-participation", "6000");
    await expect(inputs.field("coupon")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByTestId("payoff-pays-0")).toHaveText("120.000%");
    await expect(inputs.dialog.root).toHaveCount(0);
    await expect(inputs.runButton).toBeEnabled();
  });

  test("S7 all Put matches main, all Call gives the same Premium and Inbuilt, and the payoff at 0% is 0.00% in both", async ({ page, inputs, nav }) => {
    test.setTimeout(180_000);
    const live = Boolean(process.env.BASE_URL);
    // The all Put book at the mock close: the premium tests/call.test.ts pins, and the Pricer headline's Actual Inbuilt.
    const main = { premium: 51.257976441289756, inbuilt: 0.08483081925578356 };

    await inputs.goto();
    await inputs.run();
    const put = await readRun(page, nav);
    if (!live) {
      expect(close(put.premium, main.premium, 1e-9), `put premium ${put.premium}`).toBe(true);
      expect(close(put.inbuilt, main.inbuilt, 1e-9), `put inbuilt ${put.inbuilt}`).toBe(true);
    }
    expect(put.zero).toBe("0.00%");

    await nav.go("inputs");
    for (let i = 0; i < 6; i++) await inputs.fill(`positions-${i}-type`, "C");
    await inputs.run();
    const call = await readRun(page, nav);
    // Each call position carries its futures leg, so the book is the put book: same Premium and Inbuilt.
    expect(close(call.premium, put.premium, 1e-9), `call premium ${call.premium}`).toBe(true);
    expect(Math.abs(call.inbuilt - put.inbuilt), `call inbuilt ${call.inbuilt}`).toBeLessThan(0.0025);
    expect(call.zero).toBe("0.00%");
  });

  test("S8 no result before Run, and a reload clears everything", async ({ page, inputs, outputs }) => {
    await inputs.goto();
    await outputs.summary.open();
    await outputs.summary.expectGate();
    await page.goto("/");
    await inputs.goto();
    await inputs.run();
    await outputs.summary.expectResults();
    await page.reload();
    await outputs.summary.open();
    await outputs.summary.expectGate();
  });

  test("S9 to S11 tables: no pinned column, scrolling inside the wrapper, Primary SP Dashboard padding", async ({ page, inputs, nav }) => {
    test.setTimeout(180_000);
    await inputs.goto();
    await inputs.run();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const id of OUTPUT_PAGES) {
        await nav.go(id);
        await expect(page.locator(".data-table-premium").first()).toBeVisible();
        const report = await page.evaluate(() => {
          const cells = Array.from(document.querySelectorAll<HTMLElement>(".data-table-premium th, .data-table-premium td"));
          const stickyLeft = cells.filter((c) => getComputedStyle(c).position === "sticky" && getComputedStyle(c).left !== "auto").length;
          const wraps = Array.from(document.querySelectorAll<HTMLElement>(".data-table-premium")).map((t) => getComputedStyle(t.parentElement!).overflowX);
          const head = document.querySelector<HTMLElement>(".data-table-premium thead th");
          const cell = document.querySelector<HTMLElement>(".data-table-premium tbody tr:not([aria-hidden]) td");
          const pad = (el: HTMLElement | null) => (el ? `${getComputedStyle(el).paddingTop} ${getComputedStyle(el).paddingRight}` : "none");
          return {
            pinned: document.querySelectorAll(".col-pinned").length,
            stickyLeft,
            wraps,
            headPadding: pad(head),
            headFont: head ? getComputedStyle(head).fontSize : "none",
            cellPadding: pad(cell),
            pageWidth: document.documentElement.scrollWidth,
            windowWidth: window.innerWidth,
          };
        });
        const at = `${id} at ${width}`;
        expect(report.pinned, at).toBe(0);
        expect(report.stickyLeft, at).toBe(0);
        for (const o of report.wraps) expect(["auto", "scroll"], at).toContain(o);
        expect(report.pageWidth, at).toBeLessThanOrEqual(report.windowWidth);
        expect(report.headPadding, at).toBe("14px 20px");
        expect(report.headFont, at).toBe("11px");
        expect(report.cellPadding, at).toBe("11px 20px");
      }
    }
  });

  test("S12 every button is a faint neutral fill with a 1 px border on white, and text keeps 4.5 to 1", async ({ page, inputs, nav }) => {
    test.setTimeout(180_000);
    await inputs.goto();
    await inputs.run();
    for (const id of ["inputs", "pricer"] as const) {
      await nav.go(id);
      await page.mouse.move(0, 0);
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      const off = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>("button"))
          .filter((b) => b.offsetParent !== null)
          .map((b) => {
            const s = getComputedStyle(b);
            const [r, g, bl, a = "1"] = (s.backgroundColor.match(/[\d.]+/g) ?? ["0", "0", "0", "0"]);
            const alpha = s.backgroundColor === "transparent" ? 0 : Number(a);
            const neutral = Math.max(+r!, +g!, +bl!) - Math.min(+r!, +g!, +bl!) <= 40;
            return { name: b.getAttribute("aria-label") ?? b.textContent?.trim(), alpha, neutral, border: parseFloat(s.borderTopWidth), image: s.backgroundImage };
          })
          .filter((b) => b.image !== "none" || b.alpha > 0.12 || (b.alpha > 0 && !b.neutral) || b.border < 1),
      );
      expect(off, id).toEqual([]);
      const axe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      expect(
        axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))),
        `${id} contrast`,
      ).toEqual([]);
    }
  });

  test("S14 with reduced motion every Inputs section is visible after hydration", async ({ page, inputs }) => {
    await inputs.goto();
    const hidden = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("main section")).flatMap((s) => {
        const out: string[] = [];
        for (let el: HTMLElement | null = s; el && el !== document.body; el = el.parentElement) {
          if (Number(getComputedStyle(el).opacity) < 1) out.push(`${s.id || "section"} under ${el.className.toString().slice(0, 40)}`);
        }
        return out;
      }),
    );
    expect(hidden).toEqual([]);
  });

  test("S13 Inputs carry none of the removed jargon", async ({ page, inputs }) => {
    await inputs.goto();
    const text = await page.locator("main").innerText();
    // Slope is shown on purpose: it is a payoff row's kind, and each position's quantity is the change in the payoff's slope.
    for (const re of [/Outflow Step/, /ROUNDUP/, /Maturity Date/, /Strike \d+ To Strike \d+/]) expect(text, String(re)).not.toMatch(re);
  });
});
