import type { Page } from "@playwright/test";

import type { HedgingResult } from "../lib/engine/types";
import { chromiumOnly } from "./blank/helpers";
import { expect, test } from "./fixtures";
import type { InputsPage } from "./pages";
import { hook } from "./pipeline/helpers";

// Structure checks read the settled page; motion is covered by the animation smoke tests.
test.use({ reducedMotion: "reduce" });

/**
 * The reference workbooks' products typed by hand into Default Values as Payoff Terms and free Option Positions, and a book of
 * typed positions with no rows. Prices need each workbook's own market, which tests/golden checks; here Run's structure is
 * checked: each position's units, side, type, role and parity futures, and the cash part A − 1. The start level is set to
 * 76,800, the mock close rounded down to the 100 with no uplift, so every whole-percent level is a whole rupee strike and each
 * Spread's and Step's units come out exact.
 */

type Row =
  | { kind: "spread"; lower: string; upper: string; participation: string | null }
  | { kind: "slope"; lower: string; upper: string; slope: string }
  | { kind: "step"; level: string; band: string; size: string };
type Position = { percent: string; type: "P" | "C" | "F"; bidOffer?: "B" | "O"; typed?: { side: "B" | "S"; quantity: string } };
type Product = {
  name: string;
  coupon?: string;
  rows: Row[];
  anchor?: { kind: "start" | "plateau"; value: string };
  positions: Position[];
  units: number[];
  roles: string[];
  cashPart: number;
};

const START = 76_800;

/** G0's shape: two spreads, the protection Step, the decay below it and the floor's slope back. */
const accelerator = (o: { lower: string; mid: string; top: string; p1: string; p2: string | null; protection: string; size: string; decay: string; floor: string; floorUnits: string }): Row[] => [
  { kind: "spread", lower: o.lower, upper: o.mid, participation: o.p1 },
  { kind: "spread", lower: o.mid, upper: o.top, participation: o.p2 },
  { kind: "step", level: o.protection, band: "2", size: o.size },
  { kind: "slope", lower: "0", upper: o.protection, slope: o.decay },
  { kind: "slope", lower: "0", upper: o.floor, slope: `-${o.floorUnits}` },
];
const puts = (...levels: string[]): Position[] => levels.map((percent) => ({ percent, type: "P" }));

const PRODUCTS: Product[] = [
  {
    // Workbook 1, 3Y Nifty Protected Call: a Slope of 1.6 from 19.5% to 107%, the top plateau at 40%.
    name: "Protected Call",
    coupon: "40",
    rows: [{ kind: "slope", lower: "19.5", upper: "107", slope: "1.6" }],
    anchor: { kind: "plateau", value: "40" },
    positions: puts("107", "19.5"),
    units: [-1.6, 1.6],
    roles: ["slope", "slope"],
    cashPart: 0.4,
  },
  {
    // Workbook 3, PIP: 4.4 × the fall for falls up to 20%. The 100% Call takes the top slope less every other Call, 0; the Put all 4.4.
    name: "Portfolio Insurance Product",
    coupon: "0",
    rows: [{ kind: "slope", lower: "80", upper: "100", slope: "-4.4" }],
    positions: [{ percent: "200", type: "C" }, { percent: "100", type: "P" }, { percent: "100", type: "C" }, { percent: "80", type: "P" }],
    units: [0, 4.4, 0, -4.4],
    roles: ["leg", "floor", "floor", "floor"],
    cashPart: 0,
  },
  {
    // Workbook 4, Range Bound Magnifier: G0's shape from 106% with a give-back Spread of −6 from 135% to 140%, two real calls.
    name: "Range Bound Magnifier",
    coupon: "59",
    rows: [
      ...accelerator({ lower: "106", mid: "110", top: "112", p1: "1", p2: null, protection: "80", size: "25", decay: "1.25", floor: "70", floorUnits: "1" }),
      { kind: "spread", lower: "135", upper: "140", participation: "-6" },
    ],
    positions: [{ percent: "140", type: "C" }, { percent: "135", type: "C" }, ...puts("112", "110", "106", "80", "78", "70")],
    units: [6, -6, -27.5, 26.5, 1, -13.75, 12.5, 1],
    roles: ["spread", "spread", "spread", "spread", "spread", "protection", "outflow", "floor"],
    cashPart: 0.59,
  },
  {
    // Workbook 6, Nifty Ranger: G0's shape from 100% and a 1:1 give-back from 145% stopped at 300%, both calls on Offer.
    name: "Nifty Ranger",
    coupon: "72",
    rows: [
      ...accelerator({ lower: "100", mid: "108", top: "110", p1: "1", p2: "32", protection: "80", size: "28", decay: "1.4", floor: "28.5714", floorUnits: "1.4" }),
      { kind: "slope", lower: "145", upper: "300", slope: "-1" },
    ],
    positions: [{ percent: "300", type: "C", bidOffer: "O" }, { percent: "145", type: "C", bidOffer: "O" }, ...puts("110", "108", "100", "80", "78", "28.5714")],
    units: [1, -1, -32, 31, 1, -15.4, 14, 1.4],
    roles: ["floor", "floor", "spread", "spread", "spread", "protection", "outflow", "floor"],
    cashPart: 0.72,
  },
  {
    // No payoff rows: an iron condor, each quantity typed with the Override, Buy Or Sell giving its sign.
    name: "Iron Condor",
    rows: [],
    positions: [
      { percent: "110", type: "C", typed: { side: "B", quantity: "1" } },
      { percent: "105", type: "C", typed: { side: "S", quantity: "1" } },
      { percent: "95", type: "P", typed: { side: "S", quantity: "1" } },
      { percent: "90", type: "P", typed: { side: "B", quantity: "1" } },
    ],
    units: [1, -1, -1, 1],
    roles: ["leg", "leg", "leg", "leg"],
    cashPart: 0,
  },
];

/** Default Values with G0's rows and positions taken out and the start level at 76,800. */
async function clearBook(page: Page, inputs: InputsPage) {
  await inputs.goto();
  await inputs.fill("input-startLevelUplift", "0");
  await inputs.fill("input-startLevelDirection", "down");
  await expect(page.getByTestId("start-level")).toHaveText("76,800");
  // Rows out first: taking G0's rows away leaves every remaining kink on a position, so nothing pops up; with no rows left
  // the positions are a book of their own and go without a kink to miss.
  while (await page.getByTestId("payoff-remove-0").count()) await page.getByTestId("payoff-remove-0").click();
  while (await page.getByTestId("positions-remove-0").count()) await page.getByTestId("positions-remove-0").click();
  await expect(page.getByTestId("payoff-empty")).toBeVisible();
  await expect(page.getByTestId("positions-empty")).toBeVisible();
}

/** A multiple as the % the field takes: 1.6 is 160. */
const asPercent = (v: string) => String(Math.round(Number(v) * 1e6) / 1e4);

/**
 * Types a row into a new row of its kind. Default Values prefills a new row, so each To goes in before its From. A Spread with no
 * participation of its own is filled from the Coupon once every row is in.
 */
async function typeRow(page: Page, inputs: InputsPage, i: number, row: Row) {
  await page.getByTestId(`payoff-add-${row.kind}`).click();
  const f = (k: string, v: string) => inputs.fill(`input-payoffRows-${i}-${k}`, v);
  if (row.kind === "step") {
    await f("level", row.level);
    await f("band", row.band);
    await f("size", row.size);
    return;
  }
  await f("upper", row.upper);
  await f("lower", row.lower);
  if (row.kind === "slope") await f("slope", asPercent(row.slope));
  else if (row.participation == null) await inputs.clear(`input-payoffRows-${i}-participation`);
  else await f("participation", asPercent(row.participation));
}

const TYPE_NAME = { P: "Put", C: "Call", F: "Futures" } as const;

/**
 * The positions in one Bulk Edit paste, the way a desk copies a book from a sheet. Bid Or Offer is not in the paste; it is
 * picked after.
 */
async function pastePositions(page: Page, inputs: InputsPage, positions: Position[]) {
  await page.getByTestId("positions-bulk").click();
  const lines = positions.map((p) => [p.percent, TYPE_NAME[p.type], ...(p.typed ? [p.typed.side === "B" ? "Buy" : "Sell", p.typed.quantity] : [])].join("\t"));
  await page.getByTestId("bulk-positions-text").fill(lines.join("\n"));
  await expect(page.getByTestId("bulk-positions-preview")).toBeVisible();
  await page.getByTestId("bulk-positions-apply").click();
  await expect(page.getByTestId("bulk-positions")).toHaveCount(0);
  await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(positions.length);
  for (const [i, p] of positions.entries()) if (p.bidOffer) await inputs.fill(`input-positions-${i}-bidOffer`, p.bidOffer);
}

test.describe("Option Positions: any product as payoff rows and free positions", () => {
  for (const product of PRODUCTS) {
    test(`${product.name}: typed by hand, each position takes the units, side and type the payoff gives it`, async ({ page, inputs }, testInfo) => {
      chromiumOnly(testInfo);
      test.setTimeout(300_000);
      await clearBook(page, inputs);
      await inputs.fill("input-productName", product.name);
      if (product.coupon != null) await inputs.fill("input-coupon", product.coupon);
      for (const [i, row] of product.rows.entries()) await typeRow(page, inputs, i, row);
      if (product.anchor) {
        await inputs.fill("input-payoffAnchor-kind", product.anchor.kind);
        await inputs.fill("input-payoffAnchor-value", product.anchor.value);
      }
      if (product.rows.some((r) => r.kind === "spread" && r.participation == null)) await page.getByTestId("payoff-fill-from-coupon").click();
      await pastePositions(page, inputs, product.positions);

      // Before Run the page shows each position's quantity and side, from the payoff or as typed.
      for (const [i, u] of product.units.entries()) {
        const shown = (await page.getByTestId(`input-positions-${i}-quantity`).evaluate((e) => (e instanceof HTMLInputElement ? e.value : e.textContent) ?? "")).replace(/,/g, "");
        expect(Number(shown), `Position ${i + 1} quantity`).toBeCloseTo(Math.abs(u), 4);
        if (u !== 0) await expect(page.getByTestId(`input-positions-${i}-side`), `Position ${i + 1} side`).toHaveAttribute("data-value", u < 0 ? "S" : "B");
      }
      await expect(page.locator('[data-testid^="position-error-"]')).toHaveCount(0);
      await expect(page.locator('[data-testid^="payoff-error-"]')).toHaveCount(0);

      await inputs.run();
      const r = (await hook(page)).result as HedgingResult;
      expect(r.structure.startLevel).toBe(START);
      const strikes = r.structure.strikes;
      expect(strikes.map((s) => s.percent)).toEqual(product.positions.map((p) => Number(p.percent)));
      expect(strikes.map((s) => s.strike)).toEqual(product.positions.map((p) => Math.round((START * Number(p.percent)) / 100)));
      expect(strikes.map((s) => s.optionType)).toEqual(product.positions.map((p) => p.type));
      for (const [i, s] of strikes.entries()) expect(s.units, `Position ${i + 1} units`).toBeCloseTo(product.units[i]!, 9);
      expect(strikes.filter((s) => s.units !== 0).map((s) => s.side)).toEqual(product.units.filter((u) => u !== 0).map((u) => (u < 0 ? "S" : "B")));
      expect(strikes.map((s) => s.roles.join(" "))).toEqual(product.roles);
      // Real calls: the calls balance the top slope, so none carries a parity futures leg.
      expect(strikes.filter((s) => s.parityFutures)).toEqual([]);
      expect(strikes.map((s) => s.bidOffer ?? "surface")).toEqual(product.positions.map((p) => p.bidOffer ?? "surface"));
      expect(strikes.map((s) => s.overridden)).toEqual(product.positions.map((p) => Boolean(p.typed)));
      expect(r.structure.payoff.cashPart).toBeCloseTo(product.cashPart, 9);
      expect(r.structure.payoff.bookOnly).toBe(product.rows.length === 0);
      expect(r.structure.payoff.residualFutures).toBeCloseTo(0, 9);
    });
  }

  test("typing a book one position at a time shows a missing kink inline only, with no popup", async ({ page, inputs }) => {
    await clearBook(page, inputs);
    await inputs.fill("input-coupon", "0");
    await typeRow(page, inputs, 0, { kind: "slope", lower: "80", upper: "100", slope: "-4.4" });
    await page.getByTestId("positions-add").click();
    await inputs.fill("input-positions-0-percent", "100");
    await expect(page.getByTestId("position-error-0").or(page.getByTestId("positions-error"))).toContainText("The Payoff Bends At 80%");
    await page.waitForTimeout(1_500);
    await expect(inputs.dialog.root).toHaveCount(0);
  });
});
