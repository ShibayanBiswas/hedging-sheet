import { describe, expect, it } from "vitest";

import { defaultInputs, seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { compilePayoff, positionsFromPayoff } from "@/lib/engine/payoff";
import { bookReturn, clientReturn, startLevel } from "@/lib/engine/structure";
import type { OptionPosition, PayoffAnchor, PayoffRow, PricingInputs } from "@/lib/engine/types";

/**
 * The product catalog: structured products the desk may be asked for, each built through the real input model (Payoff Terms
 * rows, Option Positions, or both) and checked against its own closed-form payoff at every final level from 0% to 300% of the
 * start level in 0.5% steps. Both the term sheet's return (the rows) and the option book's (Σ units × leg payoff + the cash
 * part) must give the formula; the book spreads each Step over its band of rupee strikes, so inside a Step's band it is
 * checked as the straight line it is instead. Every book must then price: every leg finite and the goal seek solved.
 *
 * Path-dependent products (autocalls, knock-ins and knock-outs watched every day, lookbacks, cliquets, worst-of baskets,
 * memory coupons, range accruals) are not here: static options on one index at its expiries cannot replicate them. See
 * docs/MANUAL.md, What Can And Cannot Be Replicated.
 */

const market = seedMarketData();
/** Spot 9,900 × 1.006 rounds up to a start level of 10,000, so every level in 0.01% steps is a whole rupee strike. */
const SPOT = 9900;
const max0 = (x: number) => Math.max(x, 0);

type Product = {
  name: string;
  /** Closed form: the client return at a final level s, a fraction of the start level. */
  f: (s: number) => number;
  rows?: PayoffRow[];
  anchor?: PayoffAnchor;
  coupon?: number;
  /** Absent: Positions From Payoff. */
  positions?: OptionPosition[];
};

function inputsOf(p: Product): PricingInputs {
  const base = defaultInputs({ valuationDate: "2026-10-27", spot: SPOT, dailyVol: 0.009 });
  const { strikePercents: _k, participations: _p, strikeOptionTypes: _t, strikeSides: _s, decay: _d, floorUnits: _f, ...rest } = base;
  void [_k, _p, _t, _s, _d, _f];
  const rows = p.rows ?? [];
  const anchor = p.anchor ?? { kind: "start", value: 0 };
  const coupon = p.coupon ?? NaN;
  const start = startLevel({ ...rest, spot: SPOT });
  const positions = p.positions ?? positionsFromPayoff(compilePayoff(rows, anchor, coupon, start, true));
  return { ...rest, productName: p.name, coupon, payoffRows: rows, payoffAnchor: anchor, positions };
}

const put = (percent: number, side: "B" | "S" | "" = "", quantity: number | null = null): OptionPosition => ({ percent, type: "P", side, quantity });
const call = (percent: number, side: "B" | "S" | "" = "", quantity: number | null = null): OptionPosition => ({ percent, type: "C", side, quantity });
const futures = (side: "B" | "S" | "" = "", quantity: number | null = null): OptionPosition => ({ percent: 100, type: "F", side, quantity });

const GRID = Array.from({ length: 601 }, (_, j) => j / 200);

const CATALOG: Product[] = [
  // Bullish
  { name: "Capital Protected Call, Uncapped", f: (s) => 0.8 * max0(s - 1), rows: [{ kind: "slope", lower: 100, upper: null, slope: 0.8 }] },
  { name: "Capital Protected Call, Uncapped, With A Call", f: (s) => 0.8 * max0(s - 1), rows: [{ kind: "slope", lower: 100, upper: null, slope: 0.8 }], positions: [call(100)] },
  { name: "Capital Protected Call, Capped At 30%", f: (s) => Math.min(max0(s - 1), 0.3), rows: [{ kind: "spread", lower: 100, upper: 130, participation: 1 }] },
  {
    name: "Accelerator, 2x Up To A 40% Cap, 1:1 Down",
    f: (s) => (s < 1 ? s - 1 : Math.min(2 * (s - 1), 0.4)),
    rows: [
      { kind: "slope", lower: 0, upper: 100, slope: 1 },
      { kind: "spread", lower: 100, upper: 120, participation: 2 },
    ],
  },
  {
    name: "Magnifier: 1.5x A Fall Of Up To 20%, Then Nothing, Then 1:1 Below 70%",
    f: (s) => (s >= 1 ? Math.min(s - 1, 0.3) : s >= 0.8 ? 1.5 * (1 - s) : s >= 0.7 ? 0 : s - 0.7),
    rows: [
      { kind: "spread", lower: 100, upper: 130, participation: 1 },
      { kind: "slope", lower: 80, upper: 100, slope: -1.5 },
      { kind: "step", level: 80, band: 1, size: 0.3 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
  },
  // Spreads and ranges
  { name: "Bull Call Spread As A Row", f: (s) => Math.min(max0(s - 1), 0.1), rows: [{ kind: "spread", lower: 100, upper: 110, participation: 1 }] },
  { name: "Bull Call Spread As Positions", f: (s) => max0(s - 1) - max0(s - 1.1), positions: [call(100, "B", 1), call(110, "S", 1)] },
  { name: "Bear Put Spread", f: (s) => Math.min(max0(1 - s), 0.1), rows: [{ kind: "slope", lower: 90, upper: 100, slope: -1 }] },
  {
    name: "Range Bound: 8% Between 90% And 110%, Protected",
    f: (s) => (s >= 0.9 && s < 1.1 ? 0.08 : 0),
    rows: [
      { kind: "step", level: 90, band: 1, size: 0.08 },
      { kind: "step", level: 110, band: 1, size: -0.08 },
    ],
    anchor: { kind: "start", value: 0.08 },
  },
  {
    name: "Twin Win At Maturity, 70% Barrier",
    f: (s) => (s >= 0.7 ? Math.abs(s - 1) : s - 1),
    rows: [
      { kind: "slope", lower: 70, upper: 100, slope: -1 },
      { kind: "slope", lower: 100, upper: null, slope: 1 },
      { kind: "step", level: 70, band: 1, size: 0.6 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
  },
  {
    name: "Butterfly",
    f: (s) => max0(0.1 - Math.abs(s - 1)),
    rows: [
      { kind: "slope", lower: 90, upper: 100, slope: 1 },
      { kind: "slope", lower: 100, upper: 110, slope: -1 },
    ],
    anchor: { kind: "start", value: 0.1 },
  },
  {
    name: "Condor",
    f: (s) => Math.min(max0(s - 0.9), 0.05, max0(1.1 - s)),
    rows: [
      { kind: "slope", lower: 90, upper: 95, slope: 1 },
      { kind: "slope", lower: 105, upper: 110, slope: -1 },
    ],
    anchor: { kind: "start", value: 0.05 },
  },
  {
    name: "Strangle",
    f: (s) => max0(0.9 - s) + max0(s - 1.1),
    rows: [
      { kind: "slope", lower: 0, upper: 90, slope: -1 },
      { kind: "slope", lower: 110, upper: null, slope: 1 },
    ],
  },
  {
    name: "Straddle, A Put And A Call At 100%",
    f: (s) => Math.abs(s - 1),
    rows: [
      { kind: "slope", lower: 0, upper: 100, slope: -1 },
      { kind: "slope", lower: 100, upper: null, slope: 1 },
    ],
    positions: [put(100), call(100)],
  },
  // Capital at risk
  { name: "Reverse Convertible, 10% Coupon", f: (s) => 0.1 + Math.min(0, s - 1), rows: [{ kind: "slope", lower: 0, upper: 100, slope: 1 }], anchor: { kind: "start", value: 0.1 } },
  {
    name: "Barrier Reverse Convertible, 70% Barrier At Maturity",
    f: (s) => (s >= 0.7 ? 0.1 : 0.1 + s - 1),
    rows: [
      { kind: "step", level: 70, band: 1, size: 0.3 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
    anchor: { kind: "start", value: 0.1 },
  },
  {
    name: "Bonus Certificate At Maturity, 120% Bonus, 70% Barrier",
    f: (s) => (s >= 0.7 ? Math.max(s, 1.2) - 1 : s - 1),
    rows: [
      { kind: "slope", lower: 120, upper: null, slope: 1 },
      { kind: "step", level: 70, band: 1, size: 0.5 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
    anchor: { kind: "start", value: 0.2 },
  },
  {
    name: "Airbag: 1:1 Up To 50%, Protected To 80%, Cushioned Below",
    f: (s) => (s >= 1 ? Math.min(s - 1, 0.5) : s >= 0.8 ? 0 : s / 0.8 - 1),
    rows: [
      { kind: "spread", lower: 100, upper: 150, participation: 1 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.25 },
    ],
  },
  // Bearish
  { name: "Bearish Protected: 2% Plus 1.5x The Fall Below 90%", f: (s) => 0.02 + 1.5 * max0(0.9 - s), rows: [{ kind: "slope", lower: 0, upper: 90, slope: -1.5 }], anchor: { kind: "start", value: 0.02 } },
  { name: "Bearish Capped: The Fall Up To 25%", f: (s) => Math.min(max0(1 - s), 0.25), rows: [{ kind: "slope", lower: 75, upper: 100, slope: -1 }] },
  // Coupons and digitals
  { name: "Digital Coupon: 12% Above 105%", f: (s) => (s >= 1.05 ? 0.12 : 0), rows: [{ kind: "step", level: 105, band: 1, size: 0.12 }] },
  {
    name: "Step Up Ladder: 5% At 100%, 10% At 110%, 15% At 120%",
    f: (s) => (s >= 1.2 ? 0.15 : s >= 1.1 ? 0.1 : s >= 1 ? 0.05 : 0),
    rows: [
      { kind: "step", level: 100, band: 1, size: 0.05 },
      { kind: "step", level: 110, band: 1, size: 0.05 },
      { kind: "step", level: 120, band: 1, size: 0.05 },
    ],
    anchor: { kind: "start", value: 0.05 },
  },
  {
    name: "Leveraged Downside: 2x Losses Below 90%, Not Floored",
    f: (s) => (s >= 1 ? Math.min(s - 1, 0.2) : s >= 0.9 ? 0 : 2 * (s - 0.9)),
    rows: [
      { kind: "spread", lower: 100, upper: 120, participation: 1 },
      { kind: "slope", lower: 0, upper: 90, slope: 2 },
    ],
  },
  {
    name: "Leveraged Downside, Floored At A 100% Loss",
    f: (s) => (s >= 1 ? Math.min(s - 1, 0.2) : s >= 0.9 ? 0 : Math.max(2 * (s - 0.9), -1)),
    rows: [
      { kind: "spread", lower: 100, upper: 120, participation: 1 },
      { kind: "slope", lower: 0, upper: 90, slope: 2 },
      { kind: "slope", lower: 0, upper: 40, slope: -2 },
    ],
  },
  {
    name: "Partial Protection 90%, 70% Uncapped Upside",
    f: (s) => (s >= 1 ? 0.7 * (s - 1) : Math.max(s - 1, -0.1)),
    rows: [
      { kind: "slope", lower: 90, upper: 100, slope: 1 },
      { kind: "slope", lower: 100, upper: null, slope: 0.7 },
    ],
  },
  // Shapes
  { name: "Uncapped Upside, 1.5x With No Upper Limit", f: (s) => 1.5 * max0(s - 1), rows: [{ kind: "slope", lower: 100, upper: null, slope: 1.5 }] },
  {
    name: "Several Discontinuities Of Both Signs",
    f: (s) => (s >= 1.4 ? 0.1 : s >= 1.2 ? 0.25 : s >= 0.8 ? 0.05 + 0.5 * max0(s - 1) : s >= 0.6 ? -0.1 : s - 0.9),
    rows: [
      { kind: "slope", lower: 100, upper: 120, slope: 0.5 },
      { kind: "step", level: 120, band: 0.01, size: 0.1 },
      { kind: "step", level: 140, band: 0.5, size: -0.15 },
      { kind: "step", level: 80, band: 2, size: 0.15 },
      { kind: "step", level: 60, band: 1, size: 0.2 },
      { kind: "slope", lower: 0, upper: 60, slope: 1 },
    ],
    anchor: { kind: "start", value: 0.05 },
  },
  // Hedge style books, typed as positions with no payoff rows
  { name: "Collar As A Payoff", f: (s) => Math.min(Math.max(s - 1, -0.1), 0.1), rows: [{ kind: "slope", lower: 90, upper: 110, slope: 1 }] },
  { name: "Collar As Positions: Long Futures, Buy Put 90, Sell Call 110", f: (s) => s - 1 + max0(0.9 - s) - max0(s - 1.1), positions: [futures("B", 1), put(90, "B", 1), call(110, "S", 1)] },
  {
    name: "Seagull: Long Futures, Buy Put 95, Sell Put 85, Sell Call 110",
    f: (s) => s - 1 + max0(0.95 - s) - max0(0.85 - s) - max0(s - 1.1),
    positions: [futures("B", 1), put(95, "B", 1), put(85, "S", 1), call(110, "S", 1)],
  },
  {
    name: "A Free Mix Of Puts, Calls And Futures",
    f: (s) => 2 * max0(0.8 - s) - 0.5 * max0(s - 1.2) + 1.5 * max0(s - 1.3) - 0.3 * (s - 1) + max0(1.05 - s) + 0.25 * max0(s - 0.875),
    positions: [put(80, "B", 2), call(120, "S", 0.5), call(130, "B", 1.5), futures("S", 0.3), put(105, "B", 1), call(87.5, "B", 0.25)],
  },
  // The owner's example, 29 Nov: G0's rows as typed.
  {
    name: "The Owner's Example",
    // 2% from 125% to 127%, then 10.05 to 102.5% at 137%; 15% protection; 1.6 below 85%, 0.6 below 70%.
    f: (s) => (s >= 1.37 ? 1.025 : s >= 1.27 ? 0.02 + 10.05 * (s - 1.27) : s >= 1.25 ? s - 1.25 : s >= 0.85 ? 0 : s >= 0.7 ? 1.6 * (s - 1) : 1.6 * (0.7 - 1) + 0.6 * (s - 0.7)),
    rows: [
      { kind: "spread", lower: 125, upper: 127, participation: 1 },
      { kind: "spread", lower: 127, upper: 137, participation: null },
      { kind: "step", level: 85, band: 1, size: 0.24 },
      { kind: "slope", lower: 0, upper: 85, slope: 1.6 },
      { kind: "slope", lower: 0, upper: 70, slope: -1 },
    ],
    coupon: 1.025,
  },
];

/** Step bands, as fractions of start: the book is a straight line across each. */
const bands = (rows: PayoffRow[]) => rows.flatMap((r) => (r.kind === "step" ? [[(r.level - r.band) / 100, r.level / 100] as const] : []));

describe("the product catalog: each payoff built from rows or positions matches its closed form from 0% to 300%", () => {
  for (const p of CATALOG) {
    describe(p.name, () => {
      const inputs = inputsOf(p);
      const r = computeHedgingSheet(inputs, market);

      it("prices: no error, every leg and the goal seek finite", () => {
        expect(r.ok ? [] : r.errors.map((e) => `${e.code} ${e.message}`)).toEqual([]);
        if (!r.ok) return;
        expect(r.pricer.legs.length).toBeGreaterThan(0);
        expect(r.pricer.legs.filter((l) => !(Number.isFinite(l.price) && Number.isFinite(l.contracts) && Number.isFinite(l.delta) && Number.isFinite(l.vega)))).toEqual([]);
        expect(Number.isFinite(r.summary.actualInbuilt)).toBe(true);
        expect(Math.abs(r.structure.payoff.residualFutures)).toBeLessThan(1e-9);
      });

      it("the rows' return is the formula at every 0.5% from 0% to 300%", () => {
        const misses = GRID.filter((s) => !(Math.abs(clientReturn(inputs, s - 1) - p.f(s)) <= 1e-12)).map((s) => `${s}: ${clientReturn(inputs, s - 1)} vs ${p.f(s)}`);
        expect(misses).toEqual([]);
      });

      it("the option book pays the formula, and the straight line across each Step's band", () => {
        if (!r.ok) return;
        const start = r.structure.startLevel;
        expect(start).toBe(10000);
        const book = (s: number) => bookReturn(inputs, r.structure.strikes, start, s - 1);
        const misses: string[] = [];
        for (const s of GRID) {
          const band = bands(p.rows ?? []).find(([lo, hi]) => s > lo + 1e-12 && s < hi - 1e-12);
          const want = band ? p.f(band[0]) + ((p.f(band[1]) - p.f(band[0])) * (s - band[0])) / (band[1] - band[0]) : p.f(s);
          if (!(Math.abs(book(s) - want) <= 1e-9)) misses.push(`${s}: ${book(s)} vs ${want}`);
        }
        expect(misses).toEqual([]);
      });
    });
  }
});
