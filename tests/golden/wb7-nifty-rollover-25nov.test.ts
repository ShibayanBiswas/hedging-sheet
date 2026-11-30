import { describe, expect, it } from "vitest";

import { daysBetween } from "@/lib/engine/dates";
import { defaultInputs, seedPricingParams } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { derivedSides } from "@/lib/engine/structure";
import type { HedgeInputs, HedgingResult, MarketData, PricingParamPoint } from "@/lib/engine/types";

import wb7 from "./fixtures/wb7-nifty-rollover-25nov.json";
import { engineCell } from "./workbook-cells";

/**
 * Workbook 7, the 5 Yr Nifty Accelerator 102.5% Rollover of 25-Nov-2026, valued 30-Nov-2026, priced on its own MarketData and
 * Pricing Params (fixtures/wb7-nifty-rollover-25nov.json, read with SheetJS from a copy; no macro run). The G0 shape on Nifty:
 * spreads 125% to 133% at 1 and 133% to 137% from the Coupon, the 85% protection step, decay 1.6 and the 70% floor, over seven
 * quarterly expiries from 29-Jan-2030. Start level ROUNDUP(spot + 150, −2), the offset before rounding: 26,100.
 *
 * Fed as the workbook holds them: its Day 1 hedge on the third expiry (Summary D15 = E12) at the typed 25,300, and its typed
 * margin, Summary Q10, as a fixed share of the notional. Its daily volatility is Summary I26 ÷ √365: I25 and I26 are both typed to
 * eight places and I25 × √365 misses I26 in the seventh digit; the Day 1 exchange and stressed blocks read I26.
 *
 * Not compared, each typed or stale:
 * - MTM & Margin req E6:E20, typed by an older Mark To Market run (E16 0.491266 lakh against Pricer K7's 0.495211), and G, H, I, K,
 *   O, P and R, which follow it. Summary Q10 is typed again, 32.795%, not K16 ÷ −100. Summary P10, Spread 2 Width, is a typed 2%.
 * - Day1 Vega Hedge AC70, the stressed block's theta in rupees at +10%: theta is a difference of two prices a day apart, and the
 *   block's spot reads I25 while its volatility reads I26, so feeding one daily volatility leaves it 2.5e-6 relative off.
 * - Pricer H5, the saved Inbuilt, and F5, J5, O5, P5, U5 and Summary E10, which follow it. The saved sheet pays P5 = 102.428%,
 *   not the Coupon C5 = 102.5%. Macro2 is Range("P5").GoalSeek Goal:=Range("C5"), ChangingCell:=Range("H5") with Excel's default
 *   Maximum Change of 0.001, and 102.428% is 0.00072 from the goal, so Goal Seek accepts the H5 it starts from: an earlier
 *   state's Inbuilt. The engine's goal seek is checked against the Inbuilt that pays C5 from the saved premium K5 and margin V5
 *   instead: 8.7632%, not the saved 8.8102%.
 */
const S = wb7.summary as Record<string, number>;
const NOT_COMPARED: Record<string, RegExp> = {
  "MTM & Margin req": /^[EGHIKOPR]\d+$/,
  Pricer: /^[FHJOPU]5$/,
  "Summary Sheet": /^(E10|P10)$/,
  "Day1 Vega Hedge": /^AC70$/,
};

function workbookMarket(): MarketData {
  const m = wb7.market;
  return {
    surface: {
      monthKey: "2026-11",
      label: wb7.source,
      deepStrike: 500,
      moneyness: m.moneyness,
      strikes: [500, ...m.moneyness],
      expiries: m.expiries,
      volsPercent: m.volsPercent,
      pricingParams: m.pricingParams as PricingParamPoint[],
      referenceUnderlyingPrice: m.anchor,
      referenceSensexPrice: m.anchor,
    },
    params: {
      ...seedPricingParams(),
      rateCapBuyingForward: m.N2,
      dividendBidOfferMultiplier: m.M2,
      bidOffer: "B",
      // MarketData B24:D32: every curve date is before the trade date, so every expiry reads the last point, D32 = Summary C5 × 100.
      rateCurve: [{ years: 0, ratePercent: m.rateCurve.at(-1)![1] as number, linkedToPremiumRate: true }],
      dividends: m.dividends.map(([date, amount]) => ({ date: date as string, amount: amount as number })),
    },
  };
}

const VALUATION = "2026-11-30";

function workbookInputs(): HedgeInputs {
  const base = defaultInputs({ valuationDate: VALUATION, spot: S.C3!, dailyVol: S.I26! / Math.sqrt(365) });
  const strikePercents = [137, 133, 125, 85, 84, 70];
  const participations = [S.K10!, null];
  return {
    ...base,
    underlying: "Nifty",
    // Pricer B5 = ROUNDUP('Summary Sheet'!D3 + 150, −2)
    startLevelUplift: 0,
    startLevelRounding: 100,
    startLevelDirection: "up",
    startLevelOffset: 150,
    startLevelOffsetBefore: true,
    strikePercents,
    participations,
    coupon: S.D10!,
    decay: S.N10!,
    floorUnits: 1,
    strikeSides: derivedSides({ strikePercents, participations, coupon: S.D10!, decay: S.N10!, floorUnits: 1 }),
    nbfcRate: S.C4!,
    premiumRate: S.C5!,
    marginGrowthRate: S.C6!,
    tenorDays: S.O10!,
    expiryCount: wb7.expiries.length,
    expiryDates: wb7.expiries,
    hedgeExpiryIndex: wb7.expiries.indexOf(wb7.hedgeExpiry),
    notionalCr: S.C15!,
    transactionCost: S.C18!,
    issuanceCost: S.D18!,
    marginCost: S.E18!,
    hedgeStrike: S.H23!,
    hedgeStrikeAuto: false,
    marginRule: "fixedShare",
    marginRate: S.Q10!,
  };
}

function price(inputs: HedgeInputs): HedgingResult<HedgeInputs> {
  const r = computeHedgingSheet(inputs, workbookMarket());
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.code}: ${e.message}`).join("; "));
  return r;
}

const r = price(workbookInputs());

/** G1's rule: 1e-6 relative, or 1e-4 absolute for prices and the bumped Greeks, 1e-9 absolute otherwise; text exactly. */
function misses(sheet: string): { compared: number; misses: string[] } {
  const cells = (wb7.cells as Record<string, Record<string, number | string>>)[sheet]!;
  const out: string[] = [];
  let compared = 0;
  for (const [address, expected] of Object.entries(cells)) {
    if (NOT_COMPARED[sheet]?.test(address)) continue;
    const read = engineCell(r, sheet, address);
    if (!read) continue;
    compared++;
    const actual = read.value;
    const ok =
      typeof expected === "string"
        ? actual === expected
        : typeof actual === "number" && Math.abs(actual - expected) <= Math.max(1e-6 * Math.abs(expected), read.kind === "price" ? 1e-4 : 1e-9);
    if (!ok) out.push(`${sheet}!${address}: workbook ${expected}, engine ${String(actual)}`);
  }
  return { compared, misses: out };
}

describe("Workbook 7: 5 Yr Nifty Accelerator 102.5% Rollover, 25-Nov-2026", () => {
  it("level 1: start level 26,100, the rupee strikes, Spread 2's derived participation 23.625 and the units", () => {
    expect(r.structure.startLevel).toBe(26100);
    expect(r.structure.strikes.map((s) => s.strike)).toEqual([35757, 34713, 32625, 22185, 21924, 18270]);
    expect(r.structure.spreadParticipations[1]).toBeCloseTo(23.625, 12);
    expect(r.schedule.hedgeExpiry).toBe("2030-07-30");
  });

  for (const [sheet, count] of [
    ["Pricer", 3386],
    ["Summary Sheet", 82],
    ["Day1 Vega Hedge", 1509],
    ["MTM & Margin req", 60],
  ] as const) {
    it(`matches ${sheet} cell by cell, every value but the typed and stale ones`, () => {
      const { compared, misses: m } = misses(sheet);
      expect(m.slice(0, 30)).toEqual([]);
      expect(compared).toBe(count);
    });
  }

  it("the pots: the typed Q10 gives the saved margin V5, and the engine's premium K5 is the saved one", () => {
    expect(Math.abs(r.pricer.header.margin - wb7.saved.V5)).toBeLessThan(1e-6);
    expect(Math.abs(r.pricer.header.premium - wb7.saved.K5) / wb7.saved.K5).toBeLessThan(1e-9);
    expect(Math.abs(r.pricer.header.deltaLakh - wb7.saved.K7)).toBeLessThan(1e-9);
  });

  it("the goal seek pays the Coupon: 8.7632%, the Inbuilt that solves P5 = C5 on the saved pots; the saved 8.8102% pays 102.428%", () => {
    const x = r.pricer.header;
    const years = x.tenorDays / 365;
    const grown = wb7.saved.K5 * (1 + x.premiumRate) ** years + wb7.saved.V5 * (1 + S.C6!) ** years;
    const solved = x.mobilisation - x.transactionCostInr - wb7.saved.V5 + (grown - x.mobilisation * (1 + S.D10!)) / (1 + x.nbfcRate) ** years;
    expect(Math.abs(x.inbuiltInr - solved)).toBeLessThan(1e-3);
    expect(r.summary.actualInbuilt).toBeCloseTo(0.0876319526, 9);
    expect(Math.abs(x.achievedCoupon - S.D10!)).toBeLessThan(1e-12);
    // The saved sheet: H5 = 8.8102% pays P5 = 102.428%, 0.072% short of the Coupon, so it is not Macro2's solution.
    expect(wb7.saved.F5).toBeCloseTo(0.0881016630, 9);
    expect(S.D10! - wb7.saved.P5).toBeCloseTo(0.000717600522, 9);
  });

  it("with the margin from the engine's own MTM 0% row, as a re-run Mark To Market macro gives, the Inbuilt is 8.7275%", () => {
    const live = price({ ...workbookInputs(), marginRule: "mtmZeroRow" });
    // The 0% row's product delta is Pricer K7, not the stale typed E16.
    expect(Math.abs(live.markToMarket.zeroRow.productRequirementLakh - wb7.saved.K7)).toBeLessThan(1e-9);
    expect(live.summary.margin).toBeCloseTo(0.3325628596, 9);
    expect(live.summary.actualInbuilt).toBeCloseTo(0.0872746273, 9);
    expect(daysBetween(VALUATION, live.schedule.maturityDate)).toBe(1940);
  });
});
