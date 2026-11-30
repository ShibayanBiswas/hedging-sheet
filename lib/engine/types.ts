export type Underlying = "Nifty" | "Sensex";
export type OptionType = "P" | "C";
/** What an option position holds: a Put, a Call or a Futures position. */
export type PositionType = OptionType | "F";
/** Buy or Sell at a strike. */
export type StrikeSide = "B" | "S";
export type BidOffer = "B" | "O";
type DailyVolSource = "calculated" | "overridden" | "fallback";
/**
 * Older saved inputs only. "custom" was the Custom Option Book: it is now empty Payoff Terms with every position's quantity
 * typed, and converts to that on the way in.
 */
type BookMode = "product" | "custom";

/**
 * One payoff row. Levels are % of the start level. Every row adds a slope over its range, and the rows add up.
 * A Spread and a Step spread their amount over the rupee width; a Slope row's slope is exact.
 */
export type PayoffRow =
  /** Pays Participation × (Upper − Lower) ÷ 100 between the two levels; a blank Participation takes what is left of the Coupon. */
  | { kind: "spread"; lower: number; upper: number; participation: number | null }
  /** Adds the slope from Lower to Upper; a blank Upper runs without limit. */
  | { kind: "slope"; lower: number; upper: number | null; slope: number }
  /** A drop of Size across the Band points below the Level, as the protection outflow step. */
  | { kind: "step"; level: number; band: number; size: number };

/** What fixes the payoff's height: the return at the start level, or the return on the top plateau above every row. */
export type PayoffAnchor = { kind: "start" | "plateau"; value: number };

/** One option position: a Put, Call or Futures at a strike, its quantity from the payoff unless typed. */
export type OptionPosition = {
  /** Strike as % of start. */
  percent: number;
  type: PositionType;
  /** "" follows the payoff's sign. A typed side against it is the strike-side error, unless the quantity is typed. */
  side: StrikeSide | "";
  /** Null is automatic, from the payoff. A number is the Override: above zero, in units per start level of notional; Buy Or Sell gives the sign. */
  quantity: number | null;
  /** Absent is the surface parameter's Bid Or Offer. */
  bidOffer?: BidOffer;
};

/** How the margin pot V is sized, Pricer V5. */
export type MarginRule = "mtmZeroRow" | "deltaNotional" | "fixedShare" | "asCost";
/**
 * Pricer row 28: one Fwd Sell rate for the valuation month (G0's 'Pricing Params'!H69); the Day 1 O26 rule at each expiry's own
 * Fwd Sell rate (workbooks 1, 2, 5 and 6, row 36); or each expiry's Fwd Sell rate as it is (workbooks 3 and 4, row 36's INDEX).
 */
export type ForwardGrowthRule = "valuationMonth" | "perExpiry" | "expiryRate";
/** 'Pricing Params'!O2: the last curve point, or the buying forward cap plus 0.5%. */
export type RateCapRule = "lastCurvePoint" | "buyingCapPlus";
export type RoundingDirection = "up" | "down";

/** One leg of a Custom Option Book, older saved inputs only. The quantity is in units per start level of notional, as Pricer row 47; Sell makes it negative. */
export type CustomLeg = {
  /** Level as percent of start, 100 for at the start level. */
  percent: number;
  optionType: OptionType;
  side: StrikeSide;
  /** Always positive. */
  quantity: number;
};

export type SpreadInput = {
  /** Buy level as a fraction above the start level, 0.25 for 125 percent. */
  buy: number;
  /** Sell level as a fraction above the start level. */
  sell: number;
  /** Participation rate, 1 for 100 percent. */
  participation: number;
};

/**
 * What the engine prices: Payoff Terms and Option Positions, or the older strike fields, which convert to rows on the way in
 * (legacyPayoffRows). Every older field is optional here.
 */
export type PricingInputs = {
  underlying: Underlying;
  /** YYYY-MM-DD, today in IST by default. */
  valuationDate: string;
  /** Fetched spot. The derived spot always equals it. NaN until the close arrives. */
  spot: number;
  startLevelUplift: number;
  startLevelRounding: number;

  nbfcRate: number;
  premiumRate: number;
  marginGrowthRate: number;

  /** Maximum coupon, 1.025 for 102.5 percent. Optional with Payoff Terms: NaN when not set; a blank Spread participation derives from it. */
  coupon: number;
  tenorDays: number;

  /** A free label for the product, used in the Product Description title and the exports. Absent reads Structured Product, or Custom Option Book for a payoff with no rows. */
  productName?: string;
  /** The payoff as rows. Absent prices the older strike fields below, converted by legacyPayoffRows. */
  payoffRows?: PayoffRow[];
  /** Absent is a return of 0 at the start level. */
  payoffAnchor?: PayoffAnchor;
  /** 1 to 20 positions in any order, independent of the rows. */
  positions?: OptionPosition[];
  /** Rupee strikes rounded to whole points, Pricer row 27; absent is true. Workbook 5 does not round. */
  roundRupeeStrikes?: boolean;
  /** The Start Level rounds up (absent) or down to the rounding step. */
  startLevelDirection?: RoundingDirection;
  /** Points added after the rounding, such as +100 for QUOTIENT(spot, 100) × 100 + 100. Absent is 0. */
  startLevelOffset?: number;
  /** The offset added before the rounding instead, as workbook 4's ROUNDUP(spot + 150, −2). Absent is after. */
  startLevelOffsetBefore?: boolean;
  /** Absent is mtmZeroRow, today's MTM 0% row. */
  marginRule?: MarginRule;
  /** Delta × Spot × Rate: the rate; Fixed % Of Notional: the share. */
  marginRate?: number;
  /** As A Cost: the funding rate the futures margin costs, 3% in workbooks 5 and 6. */
  marginFundingRate?: number;
  /** As A Cost: outstanding margin ÷ outstanding structured products, averaged with the book's own futures margin. */
  marginOutstandingRatio?: number;
  /** Absent is valuationMonth, 'Pricing Params'!H69. */
  forwardGrowthRule?: ForwardGrowthRule;
  /** Absent is lastCurvePoint. */
  rateCapRule?: RateCapRule;

  /** Older inputs: the downside participation below protection. */
  decay?: number;
  /**
   * Older inputs: strikes as percent of start, highest first. The first nSpreads + 1 are the spread levels,
   * then the protection strike, the protection outflow step and the decay floor.
   */
  strikePercents?: number[];
  /** Older inputs: one per spread, bottom spread first. Null is derived: 1 below the top, coupon-derived at the top. */
  participations?: Array<number | null>;
  /** Older inputs: units bought at the floor strike. Slope below the floor is decay minus this. */
  floorUnits?: number;
  /** Older inputs: one per strike, highest first. A call strike carries a futures leg, so the book replicates the same payoff. */
  strikeOptionTypes?: OptionType[];
  /** Older inputs: one per strike, highest first. It must match the sign of the derived units: Sell below zero, Buy above. */
  strikeSides?: StrikeSide[];
  /** Older inputs: absent is Product Payoff. */
  bookMode?: BookMode;
  /** Older inputs, Custom Option Book only: the legs in any order; a level may repeat, as a straddle needs. */
  customLegs?: CustomLeg[];

  expiryCount: number;
  /** Observation expiries, YYYY-MM-DD, each the last expiry weekday of its month. "" marks a blank field. */
  expiryDates: string[];
  /** Index into the expiry list, or null for the median. */
  hedgeExpiryIndex: number | null;

  notionalCr: number;
  transactionCost: number;
  issuanceCost: number;
  marginCost: number;

  dailyVol: number;
  dailyVolSource: DailyVolSource;
  exposureMargin: number;
  futuresMargin: number;
  hedgeStrike: number;
  hedgeStrikeAuto: boolean;

  exchangeForwardRate: number;
  exchangeDiscountRate: number;
  stressedForwardRate: number;
  stressedDiscountRate: number;
  stressSigmas: number;
  stressDays: number;
  stressVolMultiplier: number;

  /**
   * The desk's own Reference Nifty or Sensex Price, typed on the Market Data tab over the surface's own price (or the Yahoo
   * close on or before the 1st of its month where it has none). It moves the surface's strike axis, so every leg's volatility,
   * for this desk only, never the dividends; the shared surface is never written. Absent is the price beneath.
   */
  referencePriceOverrides?: Partial<Record<Underlying, number>>;
  /** Per-leg volatility overrides keyed "block-expiry", as a decimal. */
  legVolOverrides: Record<string, number>;
  /** Day 1 hedge fair volatility override, as a decimal. */
  hedgeVolOverride: number | null;
};

/** The older inputs, every strike field filled: what defaultInputs builds and the fixtures hold. The engine prices them as rows. */
export type HedgeInputs = PricingInputs & {
  decay: number;
  strikePercents: number[];
  participations: Array<number | null>;
  floorUnits: number;
  strikeOptionTypes: OptionType[];
  strikeSides: StrikeSide[];
};

export type PricingParamPoint = {
  date: string;
  volBump: number;
  /** 'Pricing Params' column D, the Vol - Bid/Offer add-on an Offer leg takes on top of the bump. Absent is 0. */
  volBidOffer?: number;
  fwdSellRate: number;
  incMargin?: number;
  fullMargin?: number;
  marginCost?: number;
};

export type VolSurface = {
  monthKey: string;
  label: string;
  deepStrike: number;
  moneyness: number[];
  strikes: number[];
  expiries: string[];
  /** Percent points, 13.39 means 13.39 percent. First column is the Deep strike. */
  volsPercent: number[][];
  pricingParams: PricingParamPoint[];
  /** Nifty 100 percent anchor: the level the desk marked the surface at, stored with it from its file or Surface Parameters. */
  referenceUnderlyingPrice?: number;
  /** Sensex 100 percent anchor, stored with the surface as the Nifty one is. */
  referenceSensexPrice?: number;
  niftyAnchorAsOf?: string;
  /**
   * Shown and priced only, never stored: the Yahoo close on or before the 1st of the surface's own month for an index whose
   * reference price the surface does not carry.
   */
  yahooReferencePrices?: Partial<Record<Underlying, number>>;
};

/** A rate curve point, anchored at the valuation date: its date is the valuation date plus this tenor. */
export type RatePoint = { years: number; ratePercent: number; linkedToPremiumRate?: boolean };
export type DividendPoint = { date: string; amount: number };

export type PricingParams = {
  forwardSellRate: number;
  premiumRateSpread: number;
  rateCapBuyingForward: number;
  /** 'Pricing Params'!O2 when the desk sets it; otherwise the last rate curve point. */
  rateCapSellingForward?: number;
  dividendBidOfferMultiplier: number;
  /** Pricer Bid or Offer row. */
  bidOffer: BidOffer;
  rateCurve: RatePoint[];
  dividends: DividendPoint[];
};

export type MarketData = {
  surface: VolSurface;
  params: PricingParams;
};

/** One priced option: a Pricer column or a Day 1 Vega Hedge row. */
export type OptionPricing = {
  valuationDate: string;
  spot: number;
  strike: number;
  maturity: string;
  /** A Futures position prices with a call's caps and dividend factor, so it reads "C" here and futures below. */
  optionType: OptionType;
  days: number;
  upperMaturity: string | null;
  lowerMaturity: string | null;
  upperForward: number | null;
  lowerForward: number | null;
  forwardGrowth: number;
  discountYield: number;
  dividends: number;
  forward: number;
  volatility: number;
  /** True when the volatility is a user override instead of the surface lookup. */
  volOverridden: boolean;
  volBump: number;
  bidOffer: BidOffer;
  price: number;
  pricePercent: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
};

/**
 * The payoff rows a strike bounds: a spread level, the top (protection) or foot (outflow) of a step, the end of a negative
 * slope (floor) or of a positive one (slope). A position with no payoff rows around it is a "leg".
 */
export type StrikeRole = "spread" | "protection" | "outflow" | "floor" | "slope" | "leg";

export type StrikeSlot = {
  /** Strike as percent of start, 137. */
  percent: number;
  /** Rupee strike, ROUND(start × percent / 100), unrounded when the rupee strikes are not rounded. */
  strike: number;
  roles: StrikeRole[];
  units: number;
  optionType: PositionType;
  side: StrikeSide;
  /** The position's own Bid Or Offer, absent for the surface parameter's. */
  bidOffer?: BidOffer;
  /** A call where the payoff wants a put: it carries a short futures leg, so call plus futures is the put. */
  parityFutures: boolean;
  /** The quantity is typed rather than derived from the payoff. */
  overridden: boolean;
};

export type PricerLeg = OptionPricing & {
  /** A Futures position: valued at the parity value discount × (forward − strike), with no vega. */
  futures: boolean;
  /** What the surface gives this leg, whether or not it is overridden; the Pricer cell goes back to it on a reset. */
  surfaceVolatility: number;
  strikePercent: number;
  blockIndex: number;
  expiryIndex: number;
  units: number;
  action: "Buy" | "Sell";
  contracts: number;
  optionValue: number;
  /** Product Payoff call strikes only: the futures leg worth contracts × discount × (forward − strike), so the leg values as the put. Zero in a Custom Option Book. */
  futuresAdjustment: number;
  deltaInr: number;
  deltaContracts: number;
  gammaContracts: number;
  thetaInr: number;
  vegaInr: number;
  rhoInr: number;
  incrementalMargin: number | null;
  incrementalMarginCost: number | null;
  incrementalCostInr: number | null;
  incrementalAdjustedPrice: number | null;
  fullMargin: number | null;
  fullMarginCost: number | null;
  fullCostInr: number | null;
  fullAdjustedPrice: number | null;
};

export type HedgeRow = OptionPricing & {
  move: number;
  contracts: number;
  vegaInr: number;
  deltaContracts: number;
  optionValue: number;
  deltaInr: number;
  gammaContracts: number;
  thetaInr: number;
  rhoInr: number;
};

export type HedgeMarginRow = {
  level: number;
  move: number;
  strike: number;
  expiry: string;
  quantity: number;
  dayOneFairPrice: number;
  premiumCr: number;
  exchangePrice: number;
  stressedPrice: number;
  fairPrice: number;
  initialMarginCr: number;
  exposureMarginCr: number;
  totalMarginCr: number;
};

export type MarginRow = {
  level: number;
  move: number;
  productRequirementLakh: number;
  optionDeltaLakh: number;
  residualFuturesLakh: number;
  futuresMarginCr: number;
  markToMarketCr: number;
  optionsMarginCr: number;
  totalRequirementCr: number;
  deltaChangeLakh: number;
  stepMarkToMarketCr: number;
  totalRequirementPercent: number;
};

type PayoffGridRow = {
  performance: number;
  clientReturn: number;
  maturityValueCr: number;
  preTaxIrr: number;
};

export type SummaryLeg = {
  strikePercent: number;
  strike: number;
  optionType: PositionType;
  side: StrikeSide;
  units: number;
  quantityLakh: number;
  averagePrice: number;
  premiumCr: number;
};

export type ValidationIssue = {
  field: string;
  message: string;
  /** Stable code for the edge-case popups. */
  code?: string;
  /** A suggested fix shown in the popup. */
  fix?: string;
};

/** The payoff as the outputs show it, whichever way it was entered. */
export type PayoffSummary = {
  /** No payoff rows: the positions are the product, as the Custom Option Book was. */
  bookOnly: boolean;
  /** Compiled from the older strike fields. */
  legacy: boolean;
  /** The rows, each Spread's participation resolved. */
  rows: Array<
    | { kind: "spread"; lower: number; upper: number; participation: number; derived: boolean }
    | { kind: "slope"; lower: number; upper: number | null; slope: number }
    | { kind: "step"; level: number; band: number; size: number }
  >;
  /** Where the payoff bends, % of start, highest first: each needs a position. */
  kinks: number[];
  /** A − 1: what the pots pay on top of the book, the goal seek's target. */
  cashPart: number;
  /** B, the futures left over: 0 for a book that replicates the payoff. */
  residualFutures: number;
  /** The slope above every row. Null with no payoff rows, as every value here that does not apply. */
  topSlope: number | null;
  /** 1 − the lowest level down to which the start level's return holds. */
  protection: number | null;
  /** Pricer E14: the protection drop, the Steps' sizes summed. */
  protectionLoss: number | null;
  /** The highest level, % of start, at which the client has lost everything; null when it never happens. */
  totalLossLevel: number | null;
  /** The steepest downside slope: the decay. Null for a payoff with none. */
  leverage: number | null;
  /** The highest kink less 100%. */
  targetLevel: number | null;
  /** The decay floor as a fraction of start: the highest level below 100% where a falling Slope row ends. */
  floorLevel: number | null;
  /** The return the upside spreads reach, or the top plateau: what the Coupon is checked against. */
  couponReach: number | null;
  /** The highest return up to 500% of start; null when the payoff rises without limit. */
  maxReturn: number | null;
  /** Bottom spread first, as typed. */
  spreads: Array<{ lower: number; upper: number; participation: number; derived: boolean; amount: number }>;
};

export type HedgingResult<I extends PricingInputs = PricingInputs> = {
  ok: true;
  inputs: I;
  underlyingLabel: Underlying;
  warnings: ValidationIssue[];
  schedule: { expiries: string[]; hedgeExpiry: string; maturityDate: string };
  structure: { startLevel: number; strikes: StrikeSlot[]; spreadParticipations: number[]; maxCoupon: number; payoff: PayoffSummary };
  pricer: {
    header: {
      startLevel: number;
      coupon: number;
      expiry: string;
      mobilisation: number;
      actualInbuilt: number;
      productCost: number;
      inbuiltInr: number;
      transactionCostInr: number;
      nbfcAmount: number;
      premium: number;
      nbfcRate: number;
      premiumRate: number;
      tenorDays: number;
      payout: number;
      achievedCoupon: number;
      delta: number;
      vega: number;
      rho: number;
      gamma: number;
      irr: number;
      margin: number;
      deltaLakh: number;
      spreadPayouts: number[];
      /** The futures legs of the call strikes, in rupees; zero for an all-put book. */
      futuresAdjustment: number;
      protectionLoss: number;
    };
    legs: PricerLeg[];
    halves: number;
  };
  summary: {
    actualInbuilt: number;
    irr: number;
    margin: number;
    optionExpiry: string;
    deltaContracts: number;
    deltaPercent: number;
    /** Signed vega weighting, as Summary G15 computes it. */
    vegaWeightedVol: number;
    /** Weighted by the size of each leg's vega, so long and short legs do not cancel. */
    absVegaWeightedVol: number;
    vegaCr: number;
    rhoWeightedForward: number;
    rhoCr: number;
    legs: SummaryLeg[];
    /** The futures legs of the call strikes, in crore. */
    futuresAdjustmentCr: number;
    totalPremiumCr: number;
    hedgeStrike: number;
    hedgeExpiry: string;
    hedgeQuantityLakh: number;
    hedgePrice: number;
    hedgePremiumCr: number;
    hedgeDelta: number;
    annualVol: number;
  };
  productDescription: {
    title: string;
    initialInvestment: number;
    inbuiltCr: number;
    issuanceCostCr: number;
    transactionCostCr: number;
    marginCr: number;
    nbfcCr: number;
    premiumCr: number;
    tenorDays: number;
    nbfcRate: number;
    finalNbfcCr: number;
    premiumRate: number;
    finalPremiumCr: number;
    marginRate: number;
    finalMarginCr: number;
    maturityCr: number;
    irr: number;
    /** Null when there is no NBFC and no margin money to weight. */
    weightedCompRate: number | null;
    weightedHalfYearlyRate: number | null;
    weightedQuarterlyRate: number | null;
    greeks: {
      deltaPercent: number;
      totalDelta: number;
      hedgeQuantity: number;
      hedgePremiumCr: number;
      optionsDelta: number;
      residualFutures: number;
      vegaWeightedVol: number;
      vegaCr: number;
      rhoWeightedForward: number;
      rhoCr: number;
      leverage: number;
      targetLevel: number;
    };
    payoff: PayoffGridRow[];
  };
  dayOneVegaHedge: {
    quantity: number;
    margin: HedgeMarginRow[];
    fair: HedgeRow[];
    exchange: HedgeRow[];
    stressed: HedgeRow[];
  };
  markToMarket: { rows: MarginRow[]; zeroRow: MarginRow; worstCase: MarginRow };
  diagnostics: {
    /** Milliseconds per engine stage, in order. */
    timings: Record<string, number>;
    solverIterations: number;
    /** Every goal seek evaluation of the last margin loop pass: the Inbuilt tried and the coupon residual. */
    solverTrace: Array<{ inbuilt: number; residual: number }>;
    /** Achieved coupon less the target coupon after the goal seek. */
    goalSeekResidual: number;
    /** The rate curve as dated points from the valuation date, as every leg reads it. */
    curvePoints: Array<{ date: string; rate: number }>;
    loopPasses: number;
    loopResidual: number;
    /** The Pricer spot bump after the stress loop. Always 0: the loop resets it. */
    spotBumpAfterStress: number;
    /** Largest gap between the client payoff and the option book across every kink. */
    payoffBookGap: number;
  };
};

export type HedgingFailure = {
  ok: false;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};
