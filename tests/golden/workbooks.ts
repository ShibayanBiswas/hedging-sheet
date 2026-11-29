import { daysBetween } from "@/lib/engine/dates";
import { defaultInputs, seedPricingParams } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import type { BidOffer, PricingInputs, HedgingResult, MarketData, MarginRule, OptionPosition, PayoffAnchor, PayoffRow, PricerLeg, VolSurface } from "@/lib/engine/types";

/**
 * The six reference hedging workbooks, read from the compact fixtures in ./fixtures (built from copies of the workbooks: see
 * docs/MANUAL.md). Each test feeds a workbook's own trade date, spot, start level, expiries, notional, tenor, rates, costs,
 * Bid Or Offer per leg, MarketData and Pricing Params, with the Per Expiry forward growth and O2 = N2 + 0.5%, and checks four
 * levels: structure, pricing per column, pots and goal seek, and Day 1 and MTM where the workbook has them.
 */

export type Column = {
  col: string;
  strike: number;
  maturity: string;
  cp: "P" | "C";
  spot: number;
  growth: number;
  discount: number;
  dividends: number;
  forward: number;
  vol: number;
  bump: number;
  bo: BidOffer;
  price: number;
  units: number | null;
  contracts: number;
  optionValue: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
  deltaContracts: number;
  vegaInr: number;
  rhoInr: number;
  gammaContracts: number;
  upperForward: number;
  lowerForward: number;
  typed?: string[];
};

type Leg = {
  pct: number;
  type: "P" | "C";
  side: "Buy" | "Sell" | "-";
  units: number | null;
  bidOffer: BidOffer;
  expiries: string[];
  typed: string[];
  columns: Column[];
};

export type Product = {
  name: string;
  row: number;
  start: number;
  round: boolean;
  terms: Record<string, unknown>;
  decomposition: { cash_A: number; futures_B: number; A_minus_1: number; pricer_total_coupon_C: number };
  pots: Record<string, number | string | null>;
  potsFormulas: Record<string, string>;
  legs: Leg[];
  /** goalseek-check.json: the saved Inbuilt against the one that solves P = C from the saved pots. */
  goalSeek: { H_saved: number; H_resolved: number; IB_saved: number; IB_resolved: number; P_saved: number; C: number } | null;
};

export type Workbook = {
  source: string;
  tradeDate: string;
  spot: number;
  market: {
    strikes: number[];
    expiries: string[];
    volsPercent: number[][];
    rateCurve: Array<[string, number]>;
    dividends: Array<[string, number]>;
    pricingParams: Array<{ date: string; volBump: number; volBidOffer: number; incMargin: number; fullMargin: number; marginCost: number; fwdSellRate: number }>;
    M2: number;
    N2: number;
    O2: number;
  };
  products: Product[];
  productDescription?: { title: string; grid: { range: string; points: Array<{ performance: number; saved: number; formula_as_written: number }> } };
  day1?: Record<string, { value: unknown } | Record<string, { value: unknown }>>;
  mtm?: Record<string, unknown>;
};

/**
 * The workbook's MarketData and Pricing Params as the engine reads them. The surface's strike axis is MarketData D2:Z2 in index
 * points, so the moneyness is each point over one anchor, and the anchor scales it back. Both anchors are the same, so the
 * dividend points, Nifty points here, are not rescaled. The rate curve's dates become tenors from the trade date.
 */
export function workbookMarket(w: Workbook): MarketData {
  const anchor = 10000;
  const surface: VolSurface = {
    monthKey: w.tradeDate.slice(0, 7),
    label: w.source,
    deepStrike: w.market.strikes[0]!,
    moneyness: w.market.strikes.slice(1).map((x) => x / anchor),
    strikes: w.market.strikes,
    expiries: w.market.expiries,
    volsPercent: w.market.volsPercent,
    pricingParams: w.market.pricingParams.map((p) => ({
      date: p.date,
      volBump: p.volBump,
      volBidOffer: p.volBidOffer,
      fwdSellRate: p.fwdSellRate,
      incMargin: p.incMargin,
      fullMargin: p.fullMargin,
      marginCost: p.marginCost,
    })),
    referenceUnderlyingPrice: anchor,
    referenceSensexPrice: anchor,
  };
  const seed = seedPricingParams();
  return {
    surface,
    params: {
      ...seed,
      rateCapBuyingForward: w.market.N2,
      dividendBidOfferMultiplier: w.market.M2,
      bidOffer: "B",
      rateCurve: w.market.rateCurve.map(([date, ratePercent]) => ({ years: daysBetween(w.tradeDate, date) / 365, ratePercent })),
      dividends: w.market.dividends.map(([date, amount]) => ({ date, amount })),
    },
  };
}

/** A position per workbook leg, its quantity automatic and its side following the payoff, on the leg's own Bid Or Offer. */
function positionsOf(p: Product): OptionPosition[] {
  return p.legs.map((l) => ({ percent: l.pct, type: l.type, side: "", quantity: null, ...(l.bidOffer === "O" ? { bidOffer: "O" as const } : {}) }));
}

export type ProductSetup = {
  rows: PayoffRow[];
  anchor?: PayoffAnchor;
  /** Start Level Rule: QUOTIENT(spot, 100) × 100 + offset is round down with that offset. */
  startDirection: "up" | "down";
  startOffset: number;
  /** The offset added before the rounding, as ROUNDUP(spot + 150, −2). */
  startOffsetBefore?: boolean;
  marginRule: MarginRule;
  marginRate?: number;
  marginFundingRate?: number;
  marginOutstandingRatio?: number;
  marginGrowthRate: number;
  transactionCost: number;
  issuanceCost: number;
  marginCost: number;
  /** The premium pot's growth rate, Pricer M; PIP grows it at the NBFC rate L. */
  premiumRate?: number;
  coupon?: number;
  productName: string;
  positions?: OptionPosition[];
  extra?: Partial<PricingInputs>;
};

export function workbookInputs(w: Workbook, p: Product, s: ProductSetup): PricingInputs {
  const expiries = [...new Set(p.legs.flatMap((l) => l.expiries))].sort();
  const base = defaultInputs({ valuationDate: w.tradeDate, spot: w.spot, dailyVol: 0.01 });
  const num = (k: string) => Number(p.pots[k]);
  const {
    decay: _d,
    strikePercents: _k,
    participations: _p,
    floorUnits: _f,
    strikeOptionTypes: _t,
    strikeSides: _s,
    ...rest
  } = base;
  void [_d, _k, _p, _f, _t, _s];
  return {
    ...rest,
    underlying: "Nifty",
    productName: s.productName,
    startLevelUplift: 0,
    startLevelRounding: 100,
    startLevelDirection: s.startDirection,
    startLevelOffset: s.startOffset,
    startLevelOffsetBefore: s.startOffsetBefore,
    nbfcRate: num("L"),
    premiumRate: s.premiumRate ?? num("M"),
    marginGrowthRate: s.marginGrowthRate,
    coupon: s.coupon ?? num("C"),
    tenorDays: num("N"),
    payoffRows: s.rows,
    payoffAnchor: s.anchor ?? { kind: "start", value: 0 },
    positions: s.positions ?? positionsOf(p),
    roundRupeeStrikes: p.round,
    expiryCount: expiries.length,
    expiryDates: expiries,
    hedgeExpiryIndex: null,
    notionalCr: num("E") / 1e7,
    transactionCost: s.transactionCost,
    issuanceCost: s.issuanceCost,
    marginCost: s.marginCost,
    marginRule: s.marginRule,
    marginRate: s.marginRate,
    marginFundingRate: s.marginFundingRate,
    marginOutstandingRatio: s.marginOutstandingRatio,
    forwardGrowthRule: "perExpiry",
    rateCapRule: "buyingCapPlus",
    hedgeStrike: Math.ceil((w.spot + 150) / 100) * 100,
    hedgeStrikeAuto: false,
    ...s.extra,
  };
}

export function price(inputs: PricingInputs, market: MarketData): HedgingResult {
  const r = computeHedgingSheet(inputs, market);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.code}: ${e.message}`).join("; "));
  return r;
}

/** The engine's legs of one position, expiry by expiry. */
export const legsOf = (r: HedgingResult, block: number): PricerLeg[] => r.pricer.legs.filter((l) => l.blockIndex === block);

/** Pricer O from a typed Inbuilt H with the engine's premium, transaction cost and margin: row r's own O formula. */
export function payoutFor(r: HedgingResult, h: number, opts: { premium?: number; margin?: number } = {}): number {
  const x = r.pricer.header;
  const years = x.tenorDays / 365;
  const margin = opts.margin ?? x.margin;
  const premium = opts.premium ?? x.premium;
  return (x.mobilisation - h - x.transactionCostInr - margin) * (1 + x.nbfcRate) ** years + premium * (1 + x.premiumRate) ** years + margin * (1 + r.inputs.marginGrowthRate) ** years;
}
