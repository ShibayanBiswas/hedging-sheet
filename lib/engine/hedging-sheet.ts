import { bsGreeks, bsPrice } from "@/lib/engine/black-scholes";
import { daysBetween, formatDate, parseYmd } from "@/lib/engine/dates";
import { checkInputShape } from "@/lib/engine/input-schema";
import { anchoredCurve, dividendSum, dividendYield, dividendYieldFromSum, pricerDiscountYield, readRateCurve } from "@/lib/engine/rates";
import { maturityDate, medianExpiryIndex, validateSchedule } from "@/lib/engine/schedule";
import { brentSolve } from "@/lib/engine/solver";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import {
  buildStrikes,
  cashPart,
  clientReturn,
  payoffBookGap,
  payoffLevels,
  payoffSummary,
  preTaxIrr,
  resolvePayoff,
  startLevel,
  structureWarnings,
  totalLossFall,
  validateStructure,
} from "@/lib/engine/structure";
import type {
  BidOffer,
  PricingInputs,
  HedgeMarginRow,
  HedgeRow,
  HedgingFailure,
  HedgingResult,
  MarginRow,
  MarketData,
  OptionPricing,
  OptionType,
  PositionType,
  PricerLeg,
  SummaryLeg,
  ValidationIssue,
} from "@/lib/engine/types";
import {
  forwardSellRateForMonth,
  interpolateVolPercent,
  lookupFwdSellRate,
  lookupVolBump,
  pricingParamOnOrBefore,
  withReferencePrices,
} from "@/lib/engine/vol-surface";

const CRORE = 1e7;
/** A hedge option's vega per volatility point below this share of the spot, 0.085 at 85,000, is too small to size a hedge from. */
const MIN_HEDGE_VEGA = 1e-6;
/** The highest volatility a typed override may be, 200%, as the surface allows. */
const MAX_VOL = 2;
const LAKH = 1e5;
/** The Pricer keeps two identical halves of the leg grid, B:AW and AX:CS. */
const HALVES = 2;
/** MTM & Margin req D6:D20 and the Day 1 Vega Hedge moves: −50 to +20 percent in 5 percent steps. */
const SCENARIO_MOVES = [-0.5, -0.45, -0.4, -0.35, -0.3, -0.25, -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2];

export function legKey(blockIndex: number, expiryIndex: number): string {
  return `${blockIndex}-${expiryIndex}`;
}

type PriceRequest = {
  valuationDate: string;
  spot: number;
  strike: number;
  maturity: string;
  optionType: PositionType;
  bidOffer: BidOffer;
  growth: number;
  discount: number;
  vol: number;
  volOverridden: boolean;
  volBump: number;
  dividends: number;
  curve: ReturnType<typeof readRateCurve>;
};

/**
 * A Futures position's value per contract: the parity value discount × (forward − strike), with the same bump-and-reprice
 * Greeks as an option. Delta is the discounted forward's, about 1; it has no gamma and no vega.
 */
function futuresValue(strike: number, spot: number, days: number, growth: number, discount: number): number {
  return Math.exp((-1 * discount * days) / 365) * (Math.exp((growth * days) / 365) * spot - strike);
}

function futuresGreeks(args: { spot: number; strike: number; days: number; growth: number; discount: number }) {
  const value = (spot: number, days: number, growth: number, discount: number) => futuresValue(args.strike, spot, days, growth, discount);
  const { spot, days, growth, discount } = args;
  const price = value(spot, days, growth, discount);
  return {
    price,
    delta: value(spot + 0.5, days, growth, discount) - value(spot - 0.5, days, growth, discount),
    gamma: value(spot + 1, days, growth, discount) + value(spot - 1, days, growth, discount) - 2 * price,
    theta: value(spot, days - 1, growth, discount) - price,
    vega: 0,
    rho: value(spot, days, growth + 0.01, discount + 0.01) - price,
  };
}

/** The rules of an option type for a Futures position, which is a call less a put: a call's caps and dividend factor. */
const asOption = (type: PositionType): OptionType => (type === "P" ? "P" : "C");

function priceOption(req: PriceRequest): OptionPricing {
  // Pricer B20 − B26: days to maturity.
  const days = daysBetween(req.valuationDate, req.maturity);
  // Pricer rows 35 and 49 to 53: price and bump-and-reprice Greeks.
  const args = { spot: req.spot, strike: req.strike, days, growth: req.growth, discount: req.discount };
  const g = req.optionType === "F" ? futuresGreeks(args) : bsGreeks({ ...args, vol: req.vol, type: req.optionType });
  return {
    valuationDate: req.valuationDate,
    spot: req.spot,
    strike: req.strike,
    maturity: req.maturity,
    optionType: asOption(req.optionType),
    days,
    upperMaturity: req.curve.upperMaturity,
    lowerMaturity: req.curve.lowerMaturity,
    upperForward: req.curve.upperForward,
    lowerForward: req.curve.lowerForward,
    forwardGrowth: req.growth,
    discountYield: req.discount,
    dividends: req.dividends,
    // Pricer B31 = EXP(B28 × (B20 − B26) ÷ 365) × B27
    forward: Math.exp((req.growth * days) / 365) * req.spot,
    volatility: req.vol,
    volOverridden: req.volOverridden,
    volBump: req.volBump,
    bidOffer: req.bidOffer,
    price: g.price,
    // Pricer B36 = B35 ÷ B27
    pricePercent: g.price / req.spot,
    delta: g.delta,
    gamma: g.gamma,
    theta: g.theta,
    vega: g.vega,
    rho: g.rho,
  };
}

// Pricer B30 bid or offer factor: IF(P, IF(O, 'Pricing Params'!M2, 1), IF(O, 1, M2))
function dividendMultiplier(type: PositionType, bidOffer: BidOffer, multiplier: number): number {
  if (type === "P") return bidOffer === "O" ? multiplier : 1;
  return bidOffer === "O" ? 1 : multiplier;
}

// Day1 Vega Hedge O26 = IF(B, IF(P, MAX(P26 − R26, fwd sell), MIN(fwd sell − 0.5%, P26 − R26)), …); the workbooks' Pricer row 36
// applies the same rule to every leg at its own expiry's Fwd Sell rate.
function hedgeGrowth(type: PositionType, bidOffer: BidOffer, discount: number, dividends: number, fwdSell: number): number {
  const net = discount - dividends;
  if (bidOffer === "B") return type === "P" ? Math.max(net, fwdSell) : Math.min(fwdSell - 0.005, net);
  return type === "P" ? Math.min(fwdSell - 0.005, net) : Math.max(net, fwdSell);
}

export { totalLossFall };

/**
 * The tenor as the product's title reads it: whole years from half a year, as before; months below that, and days below a
 * month, so a short tenor never reads 0 Year.
 */
export function tenorInWords(days: number): string {
  const years = Math.round(days / 365);
  if (years >= 1) return `${years} Year`;
  const month = 365 / 12;
  return days >= month ? `${Math.round(days / month)} Month` : `${Math.max(1, Math.round(days))} Day`;
}

function validateInputs(
  inputs: PricingInputs,
  market?: MarketData,
): { errors: ValidationIssue[]; warnings: ValidationIssue[]; dates: string[] } {
  const warnings: ValidationIssue[] = [];
  const shape = checkInputShape(inputs);
  if (shape.length) return { errors: shape, warnings, dates: [] };
  const errors: ValidationIssue[] = [];
  // The older inputs need their coupon and decay; Payoff Terms take the Coupon only to derive a blank participation.
  const legacy = resolvePayoff(inputs).legacy;
  const positive: Array<[keyof PricingInputs, string, string]> = [
    ["spot", "Spot", "Click Refresh From Yahoo or type the spot."],
    ["notionalCr", "Notional in Crore", "Enter the notional, such as 100."],
    ["coupon", "Coupon", "Enter the maximum coupon, such as 102.5%."],
    ["dailyVol", "Daily Volatility", "Compute it from history or type it."],
    ["hedgeStrike", "Hedge Strike", "Turn on Auto From Spot or type the strike."],
    ["decay", "Decay", "Enter the downside participation, such as 1.6."],
  ];
  for (const [key, label, fix] of positive.filter(([key]) => legacy || (key !== "coupon" && key !== "decay"))) {
    const v = inputs[key] as number;
    if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) {
      errors.push({ field: key, code: `${key}-positive`, message: `${label} must be above zero.`, fix });
    }
  }
  // The rates a margin rule reads, checked only under that rule.
  const rule = inputs.marginRule ?? "mtmZeroRow";
  const ruleRates: Array<[keyof PricingInputs, string, number, number, boolean]> =
    rule === "deltaNotional" || rule === "fixedShare"
      ? [["marginRate", rule === "fixedShare" ? "Margin Share Of Notional" : "Margin Rate", 0, 1, true]]
      : rule === "asCost"
        ? [
            ["marginFundingRate", "Funding Rate", 0, 1, true],
            ["marginOutstandingRatio", "Outstanding Ratio", 0, 10, false],
          ]
        : [];
  for (const [key, label, min, max, percent] of ruleRates) {
    const v = inputs[key] as number | undefined;
    if (!(typeof v === "number" && Number.isFinite(v) && v >= min && v <= max)) {
      const span = percent ? `${min * 100}% to ${max * 100}%` : `${min} to ${max}`;
      errors.push({ field: key, code: "margin-rule", message: `${label} must be from ${span} under this Margin Rule.`, fix: `Enter the ${label}.` });
    }
  }
  if (inputs.startLevelOffset != null && !Number.isFinite(inputs.startLevelOffset)) {
    errors.push({ field: "startLevelOffset", code: "start-level", message: "Start Level Offset must be a number of points.", fix: "Enter 0 for no offset." });
  }
  // A typed volatility must be one: above 0 and at most 200%, as the Pricer cells and the surface take.
  if (inputs.hedgeVolOverride != null && !(Number.isFinite(inputs.hedgeVolOverride) && inputs.hedgeVolOverride > 0 && inputs.hedgeVolOverride <= MAX_VOL)) {
    errors.push({
      field: "hedgeVolOverride",
      code: "hedge-vol",
      message: `The Hedge Fair Volatility Of ${(inputs.hedgeVolOverride * 100).toFixed(2)}% Must Be Above 0% And At Most 200%`,
      fix: "Type a volatility above 0%, or reset it to the surface on the Day 1 Vega Hedge tab.",
    });
  }
  const badLeg = Object.entries(inputs.legVolOverrides).find(([, v]) => !(Number.isFinite(v) && v > 0 && v <= MAX_VOL));
  if (badLeg) {
    errors.push({
      field: "legVolOverrides",
      code: "leg-vol",
      message: `A Leg Volatility Of ${(badLeg[1] * 100).toFixed(2)}% Must Be Above 0% And At Most 200%`,
      fix: "Type a volatility above 0% in that Pricer cell, or reset the leg volatilities to the surface.",
    });
  }
  // Day1 D62: the stressed spot is spot × (1 − sigmas × daily volatility × √days), which must stay above zero.
  const stressMove = inputs.stressSigmas * inputs.dailyVol * Math.sqrt(inputs.stressDays);
  if (Number.isFinite(stressMove) && stressMove >= 1) {
    errors.push({
      field: "stressSigmas",
      code: "stress-move",
      message: `The Stress Move Of ${inputs.stressSigmas} Sigmas × ${(inputs.dailyVol * 100).toFixed(3)}% × √${inputs.stressDays} Days Is ${(stressMove * 100).toFixed(1)}%, So The Stressed Spot Would Be At Or Below Zero`,
      fix: "Lower the Shock Sigmas or the Shock Days, or check the Daily Volatility, so the move stays below 100%.",
    });
  }
  const schedule = validateSchedule(inputs);
  errors.push(...schedule.errors);
  errors.push(...validateStructure(inputs));
  if (!errors.length) {
    const fall = totalLossFall(inputs);
    if (fall != null) {
      warnings.push({
        field: legacy ? "floorUnits" : "payoffRows",
        code: "loss-cap",
        message: `The Client Loss Reaches 100% At A ${(fall * 100).toFixed(1)}% Fall; Below That The Option Book Loses More Than The Payoff`,
        fix: legacy ? "Raise the Decay Reduction Below Floor, or lower the Decay." : "Add a Slope row that flattens the payoff where it reaches a 100% loss, or lower the downside slope.",
      });
    }
  }

  const firstSurface = market?.surface.expiries[0];
  const lastSurface = market?.surface.expiries[market.surface.expiries.length - 1];
  if (firstSurface && lastSurface) {
    const before = schedule.dates.filter((d) => parseYmd(d).getTime() < parseYmd(firstSurface).getTime());
    if (before.length) {
      warnings.push({
        field: "expiryDates",
        code: "expiry-surface",
        message: `${before.length} expiry ${before.length === 1 ? "date falls" : "dates fall"} before the first surface row on ${formatDate(firstSurface)}. Their volatility is read from that first row.`,
        fix: "Upload a surface with nearer expiries, or pick later expiries.",
      });
    }
    const beyond = schedule.dates.filter((d) => parseYmd(d).getTime() > parseYmd(lastSurface).getTime());
    if (beyond.length) {
      warnings.push({
        field: "expiryDates",
        code: "expiry-surface",
        message: `${beyond.length} expiry ${beyond.length === 1 ? "date falls" : "dates fall"} after the last surface row on ${formatDate(lastSurface)}. Their volatility is read from that last row.`,
        fix: "Upload a surface with longer expiries, or pick earlier expiries.",
      });
    }
  }
  return { errors, warnings, dates: schedule.dates };
}

/**
 * Regression fixtures can pin the Pricer forward growth, as a saved sheet does with a fixed 'Pricing Params'!H69.
 * The app always uses the valuation month row.
 */
export type ComputeOptions = { forwardGrowth?: number };

export function computeHedgingSheet<I extends PricingInputs>(inputs: I, shared: MarketData, options?: ComputeOptions): HedgingResult<I> | HedgingFailure {
  // A Reference Price the desk typed prices on a copy of the surface; the shared one is not touched.
  const market = inputs.referencePriceOverrides ? { ...shared, surface: withReferencePrices(shared.surface, inputs.referencePriceOverrides) } : shared;
  const validated = validateInputs(inputs, market);
  const { errors, warnings } = validated;
  if (errors.length) return { ok: false, errors, warnings };
  const dates = validated.dates;
  // Milliseconds per stage, for the development trace.
  const timings: Record<string, number> = {};
  let mark = performance.now();
  const stamp = (stage: string) => {
    const now = performance.now();
    timings[stage] = now - mark;
    mark = now;
  };

  const { surface } = market;
  // 'Pricing Params'!O2: the last curve point, or under the workbooks' rule the buying forward cap plus 0.5%.
  const params =
    inputs.rateCapRule === "buyingCapPlus" ? { ...market.params, rateCapSellingForward: market.params.rateCapBuyingForward + 0.005 } : market.params;
  const surfaceBidOffer: BidOffer = params.bidOffer ?? "B";
  // The listed hedge option follows the downside legs, which are always puts.
  const hedgeType: OptionType = "P";
  // With no payoff rows the positions are the product: no upside cash, every call a real call, and the pots return the notional.
  const resolved = resolvePayoff(inputs);
  const bookOnly = resolved.bookOnly;
  const start = startLevel(inputs);
  const strikes = buildStrikes(inputs, start);
  const terms = payoffSummary(inputs, strikes, start);
  // A - 1: what the pots pay on top of the book. The older inputs' spread payouts; 0 with no payoff rows.
  const cash = cashPart(inputs, strikes, start);
  warnings.push(...structureWarnings(inputs, strikes, start));
  const underlying = inputs.underlying;
  // Pricer E5 = Summary C15 × 1e7
  const notional = inputs.notionalCr * CRORE;
  const nLive = dates.length;
  const hedgeIdx =
    inputs.hedgeExpiryIndex != null && inputs.hedgeExpiryIndex >= 0 && inputs.hedgeExpiryIndex < nLive
      ? inputs.hedgeExpiryIndex
      : medianExpiryIndex(nLive);
  const hedgeExpiry = dates[hedgeIdx]!;
  const premiumRate = inputs.premiumRate;
  const longest = dates[dates.length - 1]!;
  const curvePoints = anchoredCurve(params.rateCurve, inputs.valuationDate, premiumRate, longest);
  // Pricer B28 = 'Pricing Params'!H69: the Forward Sell Rate of the valuation month, one value for every leg.
  const pricerGrowth = options?.forwardGrowth ?? forwardSellRateForMonth(surface.pricingParams, inputs.valuationDate);
  const growthRule = inputs.forwardGrowthRule ?? "valuationMonth";

  // ------------------------------------------------------------ Pricer legs
  type LegSetup = { slotIndex: number; expiryIndex: number; maturity: string; vol: number; surfaceVol: number; volBump: number; overridden: boolean };
  const setups: LegSetup[] = [];
  strikes.forEach((slot, blockIndex) => {
    const legBidOffer = slot.bidOffer ?? surfaceBidOffer;
    dates.forEach((maturity, expiryIndex) => {
      const override = inputs.legVolOverrides[legKey(blockIndex, expiryIndex)];
      // Pricer B33 = the Pricing Params vol bump of the expiry; B32: bilinear lookup on the surface, then + B33. An Offer leg adds
      // the Vol - Bid/Offer column, workbook row 41.
      const volBump =
        lookupVolBump(surface.pricingParams, maturity) + (legBidOffer === "O" ? (pricingParamOnOrBefore(surface.pricingParams, maturity)?.volBidOffer ?? 0) : 0);
      const surfaceVol = interpolateVolPercent(surface, slot.strike, maturity, underlying, inputs.spot) / 100 + volBump;
      const overridden = typeof override === "number" && Number.isFinite(override);
      setups.push({ slotIndex: blockIndex, expiryIndex, maturity, vol: overridden ? override : surfaceVol, surfaceVol, volBump, overridden });
    });
  });
  // An option priced at no volatility has no price: a surface cell of 0 or one that is not a number, or a typed 0, would end as
  // Could Not Solve with the wrong advice. Name the position and the expiry instead. Futures take no volatility.
  const flat = setups.find((s) => strikes[s.slotIndex]!.optionType !== "F" && !(Number.isFinite(s.vol) && s.vol > 0));
  if (flat) {
    const slot = strikes[flat.slotIndex]!;
    return {
      ok: false,
      errors: [
        {
          field: `positions.${flat.slotIndex}.percent`,
          code: "leg-vol",
          message: `Position ${flat.slotIndex + 1} At ${slot.percent}% Expiring ${formatDate(flat.maturity)} Has No Volatility: ${flat.overridden ? "Its Typed Volatility" : "The Surface"} Gives ${Number.isFinite(flat.vol) ? `${(flat.vol * 100).toFixed(2)}%` : "No Number"}`,
          fix: flat.overridden
            ? "Type that leg's volatility above 0% on the Pricer, or reset it to the surface's, then run again."
            : "Check that expiry's row and that strike's column of the volatility surface on Market Data, then run again.",
        },
      ],
      warnings,
    };
  }

  /** Prices every leg at the spot: Pricer B27 = B2 × (1 + J7) with the spot bump J7 at 0. */
  // The curve and the dividends paid before each expiry do not move with the spot: read once per maturity, so a large book
  // (100 positions by 120 expiries) and its 15 stress moves stay quick. The arithmetic is unchanged.
  const curveAt = new Map<string, ReturnType<typeof readRateCurve>>();
  const dividendsAt = new Map<string, number>();
  const curveOf = (maturity: string) => {
    let c = curveAt.get(maturity);
    if (!c) curveAt.set(maturity, (c = readRateCurve(curvePoints, maturity)));
    return c;
  };
  const dividendSumOf = (maturity: string) => {
    let d = dividendsAt.get(maturity);
    if (d == null) dividendsAt.set(maturity, (d = dividendSum(params.dividends, maturity)));
    return d;
  };
  /** The rates of a leg at a spot: discount, dividends and forward growth, as Pricer rows 28 to 30. */
  const legRates = (slot: (typeof strikes)[number], maturity: string, spot: number) => {
    const bidOffer = slot.bidOffer ?? surfaceBidOffer;
    const curve = curveOf(maturity);
    const discount = pricerDiscountYield(curve.rate, asOption(slot.optionType), bidOffer, params, premiumRate);
    const dividends = dividendYieldFromSum(
      dividendSumOf(maturity),
      maturity,
      inputs.valuationDate,
      spot,
      dividendMultiplier(asOption(slot.optionType), bidOffer, params.dividendBidOfferMultiplier),
    );
    // Per Expiry, workbook row 36: the Day 1 O26 rule at the leg's own expiry, VLOOKUP(maturity, 'Pricing Params'!B:H, 7); or that
    // expiry's rate as it is, INDEX('Pricing Params'!B:H, MATCH(maturity, B, 1), 7).
    const growth =
      growthRule === "perExpiry"
        ? hedgeGrowth(asOption(slot.optionType), bidOffer, discount, dividends, lookupFwdSellRate(surface.pricingParams, maturity))
        : growthRule === "expiryRate"
          ? lookupFwdSellRate(surface.pricingParams, maturity)
          : pricerGrowth;
    return { bidOffer, curve, discount, dividends, growth };
  };

  const priceBook = (): PricerLeg[] =>
    setups.map(({ slotIndex, expiryIndex, maturity, vol, surfaceVol, volBump, overridden }) => {
      const slot = strikes[slotIndex]!;
      const spot = inputs.spot;
      const { bidOffer, curve, discount, dividends, growth } = legRates(slot, maturity, spot);
      const request: PriceRequest = {
        valuationDate: inputs.valuationDate,
        spot,
        strike: slot.strike,
        maturity,
        optionType: slot.optionType,
        bidOffer,
        growth,
        discount,
        vol,
        volOverridden: overridden,
        volBump,
        dividends,
        curve,
      };
      const priced = priceOption(request);
      // A call where the payoff wants a put holds the call and a short futures leg worth discount × (forward − strike): together
      // the put. Its Greeks are the combined position's, which by parity are the put's; vega and gamma are the same either way.
      // A real call, as the give-back calls or any call with no payoff rows, is the call alone, with its own Greeks.
      const combined = slot.parityFutures ? priceOption({ ...request, optionType: "P" }) : priced;
      // Pricer B55 = B47 × E5 ÷ B5 ÷ (2 × COUNTIF(B25:I25, "P"))
      const contracts = (slot.units * notional) / start / (HALVES * nLive);
      const pp = pricingParamOnOrBefore(surface.pricingParams, maturity);
      const t = priced.days / 365;
      // Pricer B38 = IF(B34 = "B", 0, VLOOKUP(Inc. Margin)); B39, B43, B44 from 'Pricing Params'.
      const incMargin = bidOffer === "B" ? 0 : (pp?.incMargin ?? null);
      const marginCost = pp?.marginCost ?? null;
      const fullMargin = pp?.fullMargin ?? null;
      // Pricer B40 = B38 × B27 × B39 × T; B45 = B43 × B27 × B44 × T
      const incCost = incMargin != null && marginCost != null ? incMargin * spot * marginCost * t : null;
      const fullCost = fullMargin != null && marginCost != null ? fullMargin * spot * marginCost * t : null;
      return {
        ...priced,
        futures: slot.optionType === "F",
        surfaceVolatility: surfaceVol,
        strikePercent: slot.percent,
        blockIndex: slotIndex,
        expiryIndex,
        units: slot.units,
        // Pricer B48 = IF(B55 < 0, "Sell", "Buy")
        action: contracts < 0 ? "Sell" : "Buy",
        contracts,
        // Pricer rows 56 to 62
        delta: combined.delta,
        gamma: combined.gamma,
        theta: combined.theta,
        vega: combined.vega,
        rho: combined.rho,
        optionValue: contracts * priced.price * -1,
        futuresAdjustment: contracts * (priced.price - combined.price),
        deltaInr: combined.delta * priced.spot * contracts,
        deltaContracts: contracts * combined.delta,
        gammaContracts: contracts * combined.gamma,
        thetaInr: combined.theta * contracts,
        vegaInr: contracts * combined.vega,
        rhoInr: combined.rho * contracts,
        incrementalMargin: incMargin,
        incrementalMarginCost: marginCost,
        incrementalCostInr: incCost,
        // Pricer B41 = B35 + B40; B46 = B35 + B45
        incrementalAdjustedPrice: incCost != null ? priced.price + incCost : null,
        fullMargin,
        fullMarginCost: marginCost,
        fullCostInr: fullCost,
        fullAdjustedPrice: fullCost != null ? priced.price + fullCost : null,
      };
    });


  stamp("Schedule And Surface");
  // The stress grid below reads each move's delta on its own, so the book is priced once, at the spot.
  const legs = priceBook();
  stamp("Legs");
  const sumLegs = (book: PricerLeg[], pick: (l: PricerLeg) => number) => HALVES * book.reduce((acc, l) => acc + pick(l), 0);
  const sum = (pick: (l: PricerLeg) => number) => sumLegs(legs, pick);
  // Pricer K5, Q5, R5, S5, T5
  const premium = sum((l) => l.optionValue + l.futuresAdjustment);
  const futuresAdjustment = sum((l) => l.futuresAdjustment);
  const bookDelta = sum((l) => l.deltaContracts);
  const bookVega = sum((l) => l.vegaInr);
  const bookRho = sum((l) => l.rhoInr);
  const bookGamma = sum((l) => l.gammaContracts);
  // Summary G15 = SUMPRODUCT(B32:CS32, B61:CS61) ÷ SUM(B61:CS61)
  const vegaWeightedVol = bookVega !== 0 ? sum((l) => l.volatility * l.vegaInr) / bookVega : NaN;
  const grossVega = sum((l) => Math.abs(l.vegaInr));
  const absVegaWeightedVol = grossVega !== 0 ? sum((l) => l.volatility * Math.abs(l.vegaInr)) / grossVega : NaN;
  // Summary I15 = SUMPRODUCT(B28:CS28, B62:CS62) ÷ SUM(B62:CS62)
  const rhoWeightedForward = bookRho !== 0 ? sum((l) => l.forwardGrowth * l.rhoInr) / bookRho : NaN;

  // ------------------------------------------------------------ Day 1 Vega Hedge
  const annualVol = annualVolFromDaily(inputs.dailyVol);
  const hedgeBidOffer: BidOffer = "B";
  const hedgeCurve = readRateCurve(curvePoints, hedgeExpiry);
  // Day1 O26: VLOOKUP(F26, 'Pricing Params'!B:H, 7) and T26: VLOOKUP(F26, 'Pricing Params'!B:C, 2)
  const hedgeFwdSell = lookupFwdSellRate(surface.pricingParams, hedgeExpiry);
  const hedgeBidBump = lookupVolBump(surface.pricingParams, hedgeExpiry);
  // Day1 N26: surface lookup at the hedge strike and expiry + T26, unless overridden.
  const hedgeSurfaceVol =
    interpolateVolPercent(surface, inputs.hedgeStrike, hedgeExpiry, underlying, inputs.spot) / 100 + hedgeBidBump;
  const hedgeVolOverridden = inputs.hedgeVolOverride != null && Number.isFinite(inputs.hedgeVolOverride);
  const hedgeFairVol = hedgeVolOverridden ? inputs.hedgeVolOverride! : hedgeSurfaceVol;
  // The hedge option at no volatility has no price or vega: say where, rather than fail later on the margin it gives.
  if (!(Number.isFinite(hedgeFairVol) && hedgeFairVol > 0)) {
    return {
      ok: false,
      errors: [
        {
          field: hedgeVolOverridden ? "hedgeVolOverride" : "hedgeStrike",
          code: "leg-vol",
          message: `The Hedge Option At ${inputs.hedgeStrike.toLocaleString("en-IN")} Expiring ${formatDate(hedgeExpiry)} Has No Volatility: ${hedgeVolOverridden ? "Its Typed Volatility" : "The Surface"} Gives ${Number.isFinite(hedgeFairVol) ? `${(hedgeFairVol * 100).toFixed(2)}%` : "No Number"}`,
          fix: hedgeVolOverridden ? "Type a Hedge Fair Volatility above 0%, or clear it to use the surface's, then run again." : "Check that expiry's row of the volatility surface on Market Data, or type a Hedge Fair Volatility, then run again.",
        },
      ],
      warnings,
    };
  }
  const divMult = dividendMultiplier(hedgeType, hedgeBidOffer, params.dividendBidOfferMultiplier);

  type Block = "fair" | "exchange" | "stressed";
  const hedgeRow = (move: number, block: Block): OptionPricing => {
    // Day1 D26 = C2 × (1 + C26); D62 = C2 × (1 + C62) × (1 − 6 × F2 × √2)
    const base = inputs.spot * (1 + move);
    const spot =
      block === "stressed" ? base * (1 - inputs.stressSigmas * inputs.dailyVol * Math.sqrt(inputs.stressDays)) : base;
    // Day1 R26: dividends at the shocked spot.
    const dividends = dividendYield(params.dividends, hedgeExpiry, inputs.valuationDate, spot, divMult);
    let vol: number;
    let growth: number;
    let discount: number;
    if (block === "fair") {
      vol = hedgeFairVol;
      // Day1 P26 = FORECAST on the rate curve, no cap.
      discount = hedgeCurve.rate;
      growth = hedgeGrowth(hedgeType, hedgeBidOffer, discount, dividends, hedgeFwdSell);
    } else if (block === "exchange") {
      // Day1 N44 = F3, O44 = I2, P44 = I3
      vol = annualVol;
      growth = inputs.exchangeForwardRate;
      discount = inputs.exchangeDiscountRate;
    } else {
      // Day1 N62 = F3 × 1.25, O62 = L2, P62 = L3
      vol = annualVol * inputs.stressVolMultiplier;
      growth = inputs.stressedForwardRate;
      discount = inputs.stressedDiscountRate;
    }
    return priceOption({
      valuationDate: inputs.valuationDate,
      spot,
      strike: inputs.hedgeStrike,
      maturity: hedgeExpiry,
      optionType: hedgeType,
      bidOffer: hedgeBidOffer,
      growth,
      discount,
      vol,
      volOverridden: block === "fair" && hedgeVolOverridden,
      volBump: hedgeBidBump,
      dividends,
      curve: hedgeCurve,
    });
  };

  const fairAtZero = hedgeRow(0, "fair");
  // A hedge option with almost no vega, far from the spot or at a tiny volatility, cannot hedge any book: its quantity would be
  // astronomical, so say why instead of letting the goal seek fail on the margin it gives.
  if (bookVega !== 0 && !(Math.abs(fairAtZero.vega) >= MIN_HEDGE_VEGA * inputs.spot)) {
    return {
      ok: false,
      errors: [
        {
          field: "hedgeStrike",
          code: "hedge-vega",
          message: `The Hedge Option At ${inputs.hedgeStrike.toLocaleString("en-IN")} Has Almost No Vega, ${fairAtZero.vega.toPrecision(3)} A Point, So No Quantity Of It Can Hedge The Book`,
          fix: `Move the Hedge Strike nearer the spot of ${inputs.spot.toLocaleString("en-IN", { maximumFractionDigits: 2 })}, check the Hedge Fair Volatility, or check the Premium Growth Rate the rate curve follows, which grows the hedge option's forward, then run again.`,
        },
      ],
      warnings,
    };
  }
  // Day1 K26 = Summary H15 × 1e7 ÷ J36: book vega over the vega of one hedge option at 0 percent. A book with no vega needs no
  // hedge, whatever the hedge option's own vega; any other book reaches here only with a hedge vega the check above passed.
  const hedgeQuantity = bookVega === 0 ? 0 : -bookVega / fairAtZero.vega;
  const toHedgeRow = (move: number, p: OptionPricing): HedgeRow => ({
    ...p,
    move,
    contracts: hedgeQuantity,
    // Day1 L, M, Z, AA, AB, AC, AD
    vegaInr: hedgeQuantity * p.vega,
    deltaContracts: hedgeQuantity * p.delta,
    optionValue: hedgeQuantity * p.price * -1,
    deltaInr: p.delta * p.spot * hedgeQuantity,
    gammaContracts: hedgeQuantity * p.gamma,
    thetaInr: p.theta * hedgeQuantity,
    rhoInr: p.rho * hedgeQuantity,
  });
  const fair = SCENARIO_MOVES.map((m) => toHedgeRow(m, m === 0 ? fairAtZero : hedgeRow(m, "fair")));
  const exchange = SCENARIO_MOVES.map((m) => toHedgeRow(m, hedgeRow(m, "exchange")));
  const stressed = SCENARIO_MOVES.map((m) => toHedgeRow(m, hedgeRow(m, "stressed")));

  // Day1 F8 = −K26; G8 = H36
  const soldQuantity = -hedgeQuantity;
  const dayOneFair = fairAtZero.price;
  const hedgeMargin: HedgeMarginRow[] = SCENARIO_MOVES.map((move, i) => {
    const level = fair[i]!.spot;
    const ex = exchange[i]!.price;
    const st = stressed[i]!.price;
    const fp = fair[i]!.price;
    // Day1 L8 = (J8 − I8) × F8 ÷ 1e7 + (K8 − G8) × F8 ÷ 1e7; M8 = M6 × B8 × F8 ÷ 1e7; N8 = L8 + M8
    const initial = ((st - ex) * soldQuantity) / CRORE + ((fp - dayOneFair) * soldQuantity) / CRORE;
    const exposure = (inputs.exposureMargin * level * soldQuantity) / CRORE;
    return {
      level,
      move,
      strike: inputs.hedgeStrike,
      expiry: hedgeExpiry,
      quantity: soldQuantity,
      dayOneFairPrice: dayOneFair,
      // Day1 H8 = G8 × F8 × −1 ÷ 1e7
      premiumCr: (dayOneFair * soldQuantity * -1) / CRORE,
      exchangePrice: ex,
      stressedPrice: st,
      fairPrice: fp,
      initialMarginCr: initial,
      exposureMarginCr: exposure,
      totalMarginCr: initial + exposure,
    };
  });

  stamp("Vega Hedge");
  // ------------------------------------------------------------ Macro MTM and the stress grid
  // The macro writes each move into Pricer J7, copies K7 = SUM(B58:CQ58) ÷ 1e5 into MTM E6:E20,
  // and never resets J7. Here the full book is repriced at each bump and the bump is reset to 0.
  // Only each leg's delta in contracts is read at a move, so a move reprices the delta alone: the same bump and reprice,
  // price at spot + 0.5 less price at spot − 0.5 of the position the leg holds (the put for a call with its futures leg).
  const dayCount = new Map<string, number>();
  const daysTo = (maturity: string) => {
    let d = dayCount.get(maturity);
    if (d == null) dayCount.set(maturity, (d = daysBetween(inputs.valuationDate, maturity)));
    return d;
  };
  const bookDeltaAt = (bump: number): number => {
    const spot = inputs.spot * (1 + bump);
    const deltas = setups.map(({ slotIndex, maturity, vol }) => {
      const slot = strikes[slotIndex]!;
      const { discount, growth } = legRates(slot, maturity, spot);
      const days = daysTo(maturity);
      const contracts = (slot.units * notional) / start / (HALVES * nLive);
      let delta: number;
      if (slot.optionType === "F") {
        delta = futuresValue(slot.strike, spot + 0.5, days, growth, discount) - futuresValue(slot.strike, spot - 0.5, days, growth, discount);
      } else {
        const type: OptionType = slot.parityFutures ? "P" : slot.optionType;
        const args = { spot, strike: slot.strike, days, growth, discount, vol, type };
        delta = bsPrice({ ...args, spot: args.spot + 0.5 }) - bsPrice({ ...args, spot: args.spot - 0.5 });
      }
      return contracts * delta;
    });
    return HALVES * deltas.reduce((acc, d) => acc + d, 0);
  };
  // Macro MTM sets J7 to each move and reads K7: here each move is priced on its own, so there is no bump to put back.
  const productLakh = SCENARIO_MOVES.map((move) => (move === 0 ? sumLegs(legs, (l) => l.deltaContracts) : bookDeltaAt(move)) / LAKH);

  const zeroIdx = SCENARIO_MOVES.indexOf(0);
  const base = SCENARIO_MOVES.map((move, i) => {
    // MTM C6 = $C$16 × (1 + D6)
    const level = inputs.spot * (1 + move);
    const product = productLakh[i]!;
    // MTM F6 = Day1 M26 ÷ 1e5; G6 = E6 + F6
    const option = fair[i]!.deltaContracts / LAKH;
    const residual = product + option;
    return {
      level,
      move,
      product,
      option,
      residual,
      // MTM H6 = −G6 × $H$2 × C6 × 1e5 ÷ 1e7
      futuresMargin: (-residual * inputs.futuresMargin * level * LAKH) / CRORE,
      // MTM J6 = Day1 N8
      optionsMargin: hedgeMargin[i]!.totalMarginCr,
    };
  });
  const step = base.map(() => 0);
  const cumulative = base.map(() => 0);
  // MTM P6 = G7 × (C6 − C7) × 1e5 ÷ 1e7 and I6 = I7 + P6, built outward from 0 at row 16.
  for (let i = zeroIdx - 1; i >= 0; i--) {
    step[i] = (base[i + 1]!.residual * (base[i]!.level - base[i + 1]!.level) * LAKH) / CRORE;
    cumulative[i] = cumulative[i + 1]! + step[i]!;
  }
  for (let i = zeroIdx + 1; i < base.length; i++) {
    step[i] = (base[i - 1]!.residual * (base[i]!.level - base[i - 1]!.level) * LAKH) / CRORE;
    cumulative[i] = step[i]! + cumulative[i - 1]!;
  }
  const marginRows: MarginRow[] = base.map((b, i) => {
    // MTM K6 = SUM(H6:J6)
    const total = b.futuresMargin + cumulative[i]! + b.optionsMargin;
    // MTM O6 = E6 − E7 above the 0 percent row, O16 = E16, O17 = E17 − E16 below.
    const deltaChange =
      i < zeroIdx ? b.product - base[i + 1]!.product : i === zeroIdx ? b.product : b.product - base[i - 1]!.product;
    return {
      level: b.level,
      move: b.move,
      productRequirementLakh: b.product,
      optionDeltaLakh: b.option,
      residualFuturesLakh: b.residual,
      futuresMarginCr: b.futuresMargin,
      markToMarketCr: cumulative[i]!,
      optionsMarginCr: b.optionsMargin,
      totalRequirementCr: total,
      deltaChangeLakh: deltaChange,
      stepMarkToMarketCr: step[i]!,
      // MTM R6 = K6 ÷ notional
      totalRequirementPercent: total / inputs.notionalCr,
    };
  });
  const zeroRow = marginRows[zeroIdx]!;
  const worstCase = marginRows.reduce((w, r) => (r.totalRequirementCr < w.totalRequirementCr ? r : w), marginRows[0]!);

  stamp("Stress And Margin");
  // ------------------------------------------------------------ pots, margin loop and Macro2
  const marginRule = inputs.marginRule ?? "mtmZeroRow";
  // As A Cost, workbooks 5 and 6: Z = AVERAGE((Q × B2 × 20%) × ((1 + 3%)^(N/365) − 1) ÷ E, ratio × ((1 + 3%)^(N/365) − 1)), the
  // Margin Cost row of the product's cost. The futures margin is the desk's Futures Margin.
  const funding = (1 + (inputs.marginFundingRate ?? 0)) ** (inputs.tenorDays / 365) - 1;
  const marginAsCost =
    marginRule === "asCost" ? ((bookDelta * inputs.spot * inputs.futuresMargin * funding) / notional + (inputs.marginOutstandingRatio ?? 0) * funding) / 2 : 0;
  // Pricer G5 = SUM(B8:B10); I5 = G5 × E5
  const costRate = inputs.transactionCost + inputs.issuanceCost + (marginRule === "asCost" ? marginAsCost : inputs.marginCost);
  const transactionCostInr = costRate * notional;
  const tenor = inputs.tenorDays;
  const nbfcGrowth = (1 + inputs.nbfcRate) ** (tenor / 365);
  const premiumGrowth = (1 + premiumRate) ** (tenor / 365);
  const marginGrowth = (1 + inputs.marginGrowthRate) ** (tenor / 365);
  // Pricer O5 = (E5 − H5 − I5 − V5)(1 + L5)^(N5/365) + K5(1 + M5)^(N5/365) + V5(1 + Summary C6)^(N5/365).
  const payoutFor = (inbuilt: number, marginInr: number) =>
    (notional - inbuilt - transactionCostInr - marginInr) * nbfcGrowth + premium * premiumGrowth + marginInr * marginGrowth;

  // Pricer V5 ÷ E5 by the Margin Rule. MTM 0% Row: Summary Q10 = MTM K16 ÷ −notional. Delta × Spot × Rate, workbooks 1 and 2:
  // V = Q × $B$2 × R. Fixed % Of Notional, workbooks 3 and 4: V = E × R. As A Cost: no margin pot. The Inbuilt moves none of them.
  const marginFractionNow = (): number => {
    if (marginRule === "deltaNotional") return (bookDelta * inputs.spot * (inputs.marginRate ?? 0)) / notional;
    if (marginRule === "fixedShare") return inputs.marginRate ?? 0;
    if (marginRule === "asCost") return 0;
    return -zeroRow.totalRequirementCr / inputs.notionalCr;
  };

  let inbuilt = 0;
  let marginFraction = marginFractionNow();
  let solverIterations = 0;
  let solverTrace: Array<{ inbuilt: number; residual: number }> = [];
  let loopPasses = 0;
  let loopResidual = Infinity;
  let converged = true;
  for (let pass = 0; pass < 50; pass++) {
    loopPasses = pass + 1;
    // Pricer V5 = E5 × Summary Q10
    const marginInr = notional * marginFraction;
    const trace: Array<{ inbuilt: number; residual: number }> = [];
    // Macro2: GoalSeek P5 = C5 by changing H5.
    const solved = brentSolve(
      (h) => {
        const residual = payoutFor(h, marginInr) / notional - 1 - cash;
        trace.push({ inbuilt: h / notional, residual });
        return residual;
      },
      -notional,
      notional,
      1e-10,
    );
    solverTrace = trace;
    solverIterations += solved.iterations;
    inbuilt = solved.root;
    converged = solved.converged && Number.isFinite(inbuilt);
    if (!converged) break;
    const next = marginFractionNow();
    loopResidual = Math.abs(next - marginFraction);
    marginFraction = next;
    if (loopResidual < 1e-9) break;
  }
  // A run is solved only when the margin pot is a number and the pots pay the target at the Inbuilt found.
  const solvedResidual = payoutFor(inbuilt, notional * marginFraction) / notional - 1 - cash;
  converged = converged && Number.isFinite(marginFraction) && Math.abs(solvedResidual) < 1e-9;
  // With no payoff rows the pots return the notional; the positions pay the book's payoff on top.
  const legacy = resolved.legacy;
  const custom = bookOnly;
  const target = `${((legacy ? inputs.coupon : cash) * 100).toFixed(2)}%`;
  if (!converged) {
    return {
      ok: false,
      errors: [
        {
          field: custom ? "positions" : "coupon",
          code: "goal-seek",
          message: custom
            ? `Could Not Solve: no Inbuilt makes the pots return the notional after ${solverIterations} tries.`
            : `Could Not Solve: no Inbuilt makes the achieved coupon equal the target of ${target} after ${solverIterations} tries.`,
          fix: custom ? "Check the position quantities and the rates, then run again." : "Lower the Coupon, widen the spreads or raise their participation, then run again.",
        },
      ],
      warnings,
    };
  }
  // An Inbuilt beyond the whole notional is no product: the rates have grown the pots past any real book.
  if (Math.abs(inbuilt) > notional) {
    const share = ((inbuilt / notional) * 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
    return {
      ok: false,
      errors: [
        {
          field: custom ? "positions" : "coupon",
          code: "goal-seek",
          message: custom
            ? `Could Not Solve: the Inbuilt that returns the notional is ${share}% of the notional, outside -100% to 100%.`
            : `Could Not Solve: the Inbuilt that pays the target of ${target} is ${share}% of the notional, outside -100% to 100%.`,
          fix: custom
            ? "Lower the position quantities, or check the Premium Growth Rate and the Margin Growth Rate, then run again."
            : "Check the Premium Growth Rate, the Margin Growth Rate and the Coupon, then run again.",
        },
      ],
      warnings,
    };
  }
  const marginInr = notional * marginFraction;
  const payout = payoutFor(inbuilt, marginInr);
  // Pricer P5 = O5 ÷ E5 − 1; U5 = (1 + P5)^(365/N5) − 1
  const achievedCoupon = payout / notional - 1;
  const irr = (1 + achievedCoupon) ** (365 / tenor) - 1;
  // Terms of the product only: a Custom Option Book has none, so they stay blank rather than show a made up number.
  const productOnly = (v: number) => (custom ? NaN : v);
  // Pricer J5 = E5 − H5 − I5 − V5; F5 = H5 ÷ E5
  const nbfcAmount = notional - inbuilt - transactionCostInr - marginInr;
  const actualInbuilt = inbuilt / notional;

  stamp("Solver");
  // ------------------------------------------------------------ Summary leg table
  const summaryLegs: SummaryLeg[] = strikes.map((slot, b) => {
    const own = legs.filter((l) => l.blockIndex === b);
    // Summary D23 = SUMIF(row 17, key, row 55) ÷ 1e5; E23 = SUMIF(row 35) ÷ (2 × live expiries)
    const contracts = HALVES * own.reduce((acc, l) => acc + l.contracts, 0);
    const avgPrice = (HALVES * own.reduce((acc, l) => acc + l.price, 0)) / (HALVES * nLive);
    const quantityLakh = contracts / LAKH;
    return {
      strikePercent: slot.percent,
      strike: slot.strike,
      optionType: slot.optionType,
      side: slot.side,
      units: slot.units,
      quantityLakh,
      averagePrice: avgPrice,
      // Summary F23 = D23 × E23 × 1e5 ÷ 1e7 × −1
      premiumCr: ((quantityLakh * avgPrice * LAKH) / CRORE) * -1,
    };
  });
  // Summary K23 = Day1 F8 ÷ 1e5; M23 = K23 × L23 × 1e5 ÷ 1e7 × −1; M24 = Day1 I36
  const hedgeQuantityLakh = soldQuantity / LAKH;
  const hedgePremiumCr = ((hedgeQuantityLakh * dayOneFair * LAKH) / CRORE) * -1;
  const hedgeDelta = fairAtZero.delta;

  // ------------------------------------------------------------ Product Description
  const nbfcCr = nbfcAmount / CRORE;
  const marginCr = marginInr / CRORE;
  const premiumCr = premium / CRORE;
  // Product Description D43, D45, D47 and D48
  const finalNbfcCr = nbfcCr * nbfcGrowth;
  const finalPremiumCr = premiumCr * premiumGrowth;
  const finalMarginCr = marginCr * marginGrowth;
  const maturityCr = finalMarginCr + finalPremiumCr + finalNbfcCr;
  // Product Description O28 = (D36 × D42 + D35 × D46) ÷ (D36 + D35)
  // With no NBFC and no margin money there is nothing to weight, so the rate is not applicable.
  const weightedCompRate = nbfcCr + marginCr > 0 ? (nbfcCr * inputs.nbfcRate + marginCr * inputs.marginGrowthRate) / (nbfcCr + marginCr) : null;
  const hedgeQty = hedgeQuantityLakh * LAKH;
  // Product Description H35 = H33 × Summary M24; H36 = H32 − H35
  const optionsDelta = hedgeQty * hedgeDelta;
  const name = inputs.productName?.trim() || (custom ? "Custom Option Book" : "Structured Product");
  const tenorLabel = tenorInWords(tenor);
  const title = custom
    ? `${tenorLabel} ${underlying} ${name} For ₹${inputs.notionalCr} Crore`
    : `${tenorLabel} ${underlying} ${name} Senior Debt For ₹${inputs.notionalCr} Crore${terms.leverage != null ? ` With ${terms.leverage} Times Leverage` : ""}`;

  const payoff = payoffLevels(inputs, strikes).map((performance) => {
    const value = clientReturn(inputs, performance);
    return {
      performance,
      clientReturn: value,
      maturityValueCr: inputs.notionalCr * (1 + value),
      preTaxIrr: preTaxIrr(value, tenor),
    };
  });

  // Pricer C13 = (H10 − G10) × K10; C14 = L10 × (J10 − I10): each Spread row's pay, bottom spread first for the older inputs.
  const spreadPayouts = terms.spreads.map((s) => s.amount);
  // The Pricer's Total Coupon, C5: the older inputs' typed Coupon, otherwise the cash part the goal seek pays.
  const coupon = legacy ? inputs.coupon : cash;

  return {
    ok: true,
    inputs,
    underlyingLabel: underlying,
    warnings,
    schedule: { expiries: dates, hedgeExpiry, maturityDate: maturityDate(inputs) },
    structure: {
      startLevel: start,
      strikes,
      spreadParticipations: terms.spreads.map((s) => s.participation),
      maxCoupon: productOnly(legacy ? spreadPayouts.reduce((a, b) => a + b, 0) : (terms.couponReach ?? NaN)),
      payoff: terms,
    },
    pricer: {
      header: {
        startLevel: start,
        coupon: productOnly(coupon),
        expiry: hedgeExpiry,
        mobilisation: notional,
        actualInbuilt,
        productCost: costRate,
        inbuiltInr: inbuilt,
        transactionCostInr,
        nbfcAmount,
        premium,
        nbfcRate: inputs.nbfcRate,
        premiumRate,
        tenorDays: tenor,
        payout,
        achievedCoupon: productOnly(achievedCoupon),
        delta: bookDelta,
        vega: bookVega,
        rho: bookRho,
        gamma: bookGamma,
        irr: productOnly(irr),
        margin: marginInr,
        // Pricer K7 = SUM of every delta column ÷ 1e5, at bump 0.
        deltaLakh: bookDelta / LAKH,
        spreadPayouts,
        futuresAdjustment,
        // Pricer E14 = E13 × E12
        protectionLoss: productOnly(terms.protectionLoss ?? NaN),
      },
      legs,
      halves: HALVES,
    },
    summary: {
      actualInbuilt,
      // Summary F10 = (1 + D10)^(365/O10) − 1
      irr: productOnly((1 + coupon) ** (365 / tenor) - 1),
      margin: marginFraction,
      optionExpiry: hedgeExpiry,
      // Summary E15 = Pricer Q5; F15 = Q5 × B2 ÷ E5
      deltaContracts: bookDelta,
      deltaPercent: (bookDelta * inputs.spot) / notional,
      vegaWeightedVol,
      absVegaWeightedVol,
      // Summary H15 = −SUM(row 61) ÷ 1e7; J15 = −SUM(row 62) ÷ 1e7
      vegaCr: (bookVega / CRORE) * -1,
      rhoWeightedForward,
      rhoCr: (bookRho / CRORE) * -1,
      legs: summaryLegs,
      // Summary F29 = SUM(F23:F28), plus the futures legs of any call strikes.
      futuresAdjustmentCr: futuresAdjustment / CRORE,
      totalPremiumCr: summaryLegs.reduce((acc, l) => acc + l.premiumCr, 0) + futuresAdjustment / CRORE,
      hedgeStrike: inputs.hedgeStrike,
      hedgeExpiry,
      hedgeQuantityLakh,
      hedgePrice: dayOneFair,
      hedgePremiumCr,
      hedgeDelta,
      annualVol,
    },
    productDescription: {
      title,
      initialInvestment: inputs.notionalCr,
      // Product Description D32 = D31 × IB; D33 and D34 from Pricer B9 and B8; D35 to D37 from the Pricer.
      inbuiltCr: inputs.notionalCr * actualInbuilt,
      issuanceCostCr: inputs.notionalCr * inputs.issuanceCost,
      transactionCostCr: inputs.notionalCr * inputs.transactionCost,
      marginCr,
      nbfcCr,
      premiumCr,
      tenorDays: tenor,
      nbfcRate: inputs.nbfcRate,
      finalNbfcCr,
      premiumRate,
      finalPremiumCr,
      marginRate: inputs.marginGrowthRate,
      finalMarginCr,
      maturityCr,
      // Product Description D49 = (D48 ÷ D31)^(365/D41) − 1
      irr: productOnly((maturityCr / inputs.notionalCr) ** (365 / tenor) - 1),
      weightedCompRate,
      // Product Description P28 and Q28
      weightedHalfYearlyRate: weightedCompRate == null ? null : 2 * ((1 + weightedCompRate) ** (1 / 2) - 1),
      weightedQuarterlyRate: weightedCompRate == null ? null : 4 * ((1 + weightedCompRate) ** (1 / 4) - 1),
      greeks: {
        deltaPercent: (bookDelta * inputs.spot) / notional,
        totalDelta: bookDelta,
        hedgeQuantity: hedgeQty,
        hedgePremiumCr,
        optionsDelta,
        residualFutures: bookDelta - optionsDelta,
        vegaWeightedVol,
        vegaCr: (bookVega / CRORE) * -1,
        rhoWeightedForward,
        rhoCr: (bookRho / CRORE) * -1,
        leverage: productOnly(terms.leverage ?? NaN),
        targetLevel: productOnly(terms.targetLevel ?? NaN),
      },
      payoff,
    },
    dayOneVegaHedge: { quantity: hedgeQuantity, margin: hedgeMargin, fair, exchange, stressed },
    markToMarket: { rows: marginRows, zeroRow, worstCase },
    diagnostics: {
      timings,
      solverIterations,
      solverTrace,
      // With no payoff rows the goal seek targets an achieved coupon of 0: the pots return the notional.
      goalSeekResidual: custom ? achievedCoupon : achievedCoupon - coupon,
      curvePoints,
      loopPasses,
      loopResidual,
      payoffBookGap: payoffBookGap(inputs, strikes, start),
    },
  };
}
