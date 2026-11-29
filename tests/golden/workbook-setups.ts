import wb1 from "./fixtures/wb1-protected-call.json";
import wb2 from "./fixtures/wb2-accel-magnifier.json";
import wb3 from "./fixtures/wb3-pip.json";
import wb4 from "./fixtures/wb4-range-bound-magnifier.json";
import wb5 from "./fixtures/wb5-draft-2019.json";
import wb6 from "./fixtures/wb6-nifty-ranger.json";
import type { PayoffRow } from "@/lib/engine/types";

import type { Product, ProductSetup, Workbook } from "./workbooks";

/**
 * Each workbook product as Payoff Terms (spec §8.3) and the workbook's own desk terms. Levels come from the workbook's legs, so a
 * level such as 100 × (1 + 13%) = 112.99999999999999 is the very number the Pricer rounds to its rupee strike.
 */

export const W1 = wb1 as unknown as Workbook;
export const W2 = wb2 as unknown as Workbook;
export const W3 = wb3 as unknown as Workbook;
export const W4 = wb4 as unknown as Workbook;
export const W5 = wb5 as unknown as Workbook;
export const W6 = wb6 as unknown as Workbook;

export const productOf = (w: Workbook, name: string): Product => {
  const p = w.products.find((x) => x.name === name);
  if (!p) throw new Error(`No product ${name} in ${w.source}`);
  return p;
};
const pct = (p: Product, i: number) => p.legs[i]!.pct;
const drop = (p: Product) => p.terms.drop as number;

/** The G0 shape: two spreads, the protection Step, the decay below protection and the floor's slope back. */
function accelerator(
  p: Product,
  o: { lower: number; mid: number; top: number; p1: number; p2: number | null; protection: number; band: number; decay: number; floor: number; floorUnits: number },
): PayoffRow[] {
  return [
    { kind: "spread", lower: o.lower, upper: o.mid, participation: o.p1 },
    { kind: "spread", lower: o.mid, upper: o.top, participation: o.p2 },
    { kind: "step", level: o.protection, band: o.band, size: drop(p) },
    { kind: "slope", lower: 0, upper: o.protection, slope: o.decay },
    { kind: "slope", lower: 0, upper: o.floor, slope: -o.floorUnits },
  ];
}

const DESK_1_TO_4 = { marginGrowthRate: 0.048, transactionCost: 0.0025, issuanceCost: 0.0013, marginCost: 0 } as const;
/** Workbooks 5 and 6: the margin is a cost, AVERAGE of the book's 20% futures margin and the outstanding ratio, funded at 3%. */
const AS_COST = { marginRule: "asCost", marginFundingRate: 0.03, marginGrowthRate: 0.048, transactionCost: 0.0025, issuanceCost: 0.0013, marginCost: 0 } as const;

// ------------------------------------------------------------------ 1 Protected Call
const pc1 = productOf(W1, "3Y Nifty Protected Call");
export const WB1_PROTECTED_CALL: ProductSetup = {
  productName: "Protected Call",
  rows: [{ kind: "slope", lower: pct(pc1, 1), upper: pct(pc1, 0), slope: 1.6 }],
  anchor: { kind: "plateau", value: 0.4 },
  startDirection: "down",
  startOffset: 100,
  marginRule: "deltaNotional",
  marginRate: 0.3,
  ...DESK_1_TO_4,
};

// ------------------------------------------------------------------ 2 Accelerator and Magnifier
const acc2 = productOf(W2, "3Y Nifty Accelerator");
export const WB2_ACCELERATOR: ProductSetup = {
  productName: "Accelerator",
  rows: accelerator(acc2, { lower: 100, mid: pct(acc2, 1), top: pct(acc2, 0), p1: 1, p2: null, protection: 80, band: 2, decay: 1.2, floor: pct(acc2, 5), floorUnits: 1.2 }),
  startDirection: "down",
  startOffset: 300,
  marginRule: "deltaNotional",
  marginRate: 0.3,
  ...DESK_1_TO_4,
};
const mag2 = productOf(W2, "3Y Nifty Magnifier");
export const WB2_MAGNIFIER: ProductSetup = {
  productName: "Magnifier",
  rows: accelerator(mag2, { lower: 100, mid: pct(mag2, 1), top: pct(mag2, 0), p1: 1, p2: null, protection: 80, band: 2, decay: 1.1, floor: pct(mag2, 5), floorUnits: 1.1 }),
  startDirection: "down",
  startOffset: 300,
  marginRule: "deltaNotional",
  marginRate: 0.25,
  ...DESK_1_TO_4,
};

// ------------------------------------------------------------------ 3 PIP
const pip = productOf(W3, "3Y Nifty Portfolio Insurance Product (PIP)");
export const WB3_PIP: ProductSetup = {
  productName: "Portfolio Insurance Product",
  rows: [{ kind: "slope", lower: 80, upper: 100, slope: -4.4 }],
  startDirection: "down",
  startOffset: 0,
  marginRule: "fixedShare",
  marginRate: 0,
  // Pricer row 36 here is INDEX('Pricing Params'!B:H, MATCH(maturity, B, 1), 7): each expiry's rate as it is, calls too.
  extra: { forwardGrowthRule: "expiryRate" },
  // Pricer O8 grows the premium at L8, the NBFC rate, not M8: a workbook typo. Fed only to reproduce the saved values; the app
  // grows premium at the Premium Growth Rate.
  premiumRate: Number(pip.pots.L),
  ...DESK_1_TO_4,
};

// ------------------------------------------------------------------ 4 Range Bound Magnifier
const rbm = productOf(W4, "3Y Nifty Range Bound Magnifier");
/** Summary R10, typed: 27.219% of the notional, not the MTM's 0% row (13.65%). */
const WB4_MARGIN_SHARE = 0.27219277803110004;
export const WB4_RANGE_BOUND: ProductSetup = {
  productName: "Range Bound Magnifier",
  rows: [
    ...accelerator(rbm, { lower: pct(rbm, 4), mid: pct(rbm, 3), top: pct(rbm, 2), p1: 1, p2: null, protection: 80, band: 2, decay: 1.25, floor: 70, floorUnits: 1 }),
    // The give-back: 30% of the coupon lost between +35% and +40%, Summary L26:O27.
    { kind: "spread", lower: 135, upper: 140, participation: -6 },
  ],
  // =ROUNDUP(B2 + 150, −2): 150 points before rounding up, 16,000 at the workbook's 15,818.56 and right at any spot.
  startDirection: "up",
  startOffset: 150,
  startOffsetBefore: true,
  marginRule: "fixedShare",
  marginRate: WB4_MARGIN_SHARE,
  extra: { forwardGrowthRule: "expiryRate" },
  ...DESK_1_TO_4,
};

// ------------------------------------------------------------------ 5 Draft 2019, eight products
/** Pricer B18 = 834.54 ÷ 3685.69, outstanding margin over outstanding structured products. */
const WB5_RATIO = 834.54 / 3685.69;
const p5 = (name: string) => productOf(W5, name);
const protectedCall5 = (p: Product): ProductSetup => ({
  productName: "Protected Call",
  rows: [{ kind: "slope", lower: pct(p, 1), upper: pct(p, 0), slope: 2.55 }],
  anchor: { kind: "plateau", value: 0.475 },
  startDirection: "down",
  startOffset: 100,
  marginOutstandingRatio: WB5_RATIO,
  ...AS_COST,
});
const accelerator5 = (p: Product, o: { lower: number; mid: number; top: number; p1: number; p2: number; protection: number; offset: number; name: string }): ProductSetup => ({
  productName: o.name,
  rows: accelerator(p, { ...o, band: 2, decay: 1.4, floor: pct(p, p.legs.length - 1), floorUnits: 1.4 }),
  startDirection: "down",
  startOffset: o.offset,
  marginOutstandingRatio: WB5_RATIO,
  ...AS_COST,
});
export const WB5_PRODUCTS: Array<{ name: string; setup: ProductSetup }> = [
  { name: "2019 Protected Call", setup: protectedCall5(p5("2019 Protected Call")) },
  { name: "2019 Protected Call 6 Year", setup: protectedCall5(p5("2019 Protected Call 6 Year")) },
  {
    name: "2019 Nifty Accelerator",
    setup: accelerator5(p5("2019 Nifty Accelerator"), { name: "Accelerator", lower: 104, mid: 117, top: 120, p1: 1.5, p2: 18.5, protection: 70, offset: 200 }),
  },
  {
    name: "2019 Uncapped Accelerator",
    setup: (() => {
      const s = accelerator5(p5("2019 Uncapped Accelerator"), { name: "Uncapped Accelerator", lower: 100, mid: 113, top: 116, p1: 1.5, p2: 13.5, protection: 85, offset: 200 });
      // Above +60% the client takes the rise 1:1: the 160% call, on Offer.
      return { ...s, rows: [...s.rows, { kind: "slope", lower: 160, upper: null, slope: 1 }] };
    })(),
  },
  {
    name: "2019 Nifty Accelerator 7 Year",
    setup: accelerator5(p5("2019 Nifty Accelerator 7 Year"), { name: "Accelerator", lower: 104, mid: 117, top: 120, p1: 1.5, p2: 18.5, protection: 70, offset: 200 }),
  },
  {
    name: "2019 Nifty Magnifier",
    setup: accelerator5(p5("2019 Nifty Magnifier"), { name: "Magnifier", lower: 100, mid: 107.5, top: 110, p1: 1, p2: 21, protection: 70, offset: 100 }),
  },
  {
    name: "2019 Nifty Magnifier 7 Year",
    setup: accelerator5(p5("2019 Nifty Magnifier 7 Year"), { name: "Magnifier", lower: 100, mid: 107.5, top: 110, p1: 1, p2: 21, protection: 70, offset: 100 }),
  },
  {
    name: "2019 Nifty Accelerator (Leverage)",
    setup: (() => {
      const p = p5("2019 Nifty Accelerator (Leverage)");
      return {
        productName: "Accelerator",
        rows: [
          { kind: "spread", lower: 104, upper: 120, participation: 4.5 },
          { kind: "step", level: 85, band: 2, size: drop(p) },
          { kind: "slope", lower: 0, upper: 85, slope: 1.4 },
          { kind: "slope", lower: 0, upper: pct(p, p.legs.length - 1), slope: -1.4 },
        ],
        startDirection: "down",
        startOffset: 200,
        marginOutstandingRatio: WB5_RATIO,
        ...AS_COST,
      } satisfies ProductSetup;
    })(),
  },
];

// ------------------------------------------------------------------ 6 Nifty Ranger
const ranger = productOf(W6, "Nifty Ranger (customised)");
/** Pricer B13 = C13 ÷ D13 = 1,167 ÷ 4,410. */
const WB6_RATIO = 1167 / 4410;
export const WB6_RANGER: ProductSetup = {
  productName: "Nifty Ranger",
  rows: [
    ...accelerator(ranger, { lower: 100, mid: 108, top: 110, p1: 1, p2: 32, protection: 80, band: 2, decay: 1.4, floor: pct(ranger, 7), floorUnits: 1.4 }),
    // As priced: a 1:1 give-back from +45%, stopped at +200% by the 300% call. The payoff rows say exactly that; see docs/MANUAL.md.
    { kind: "slope", lower: 145, upper: 300, slope: -1 },
  ],
  startDirection: "down",
  startOffset: 100,
  marginOutstandingRatio: WB6_RATIO,
  ...AS_COST,
};
