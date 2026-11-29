import { defaultInputs } from "@/lib/engine/defaults";
import { legacyPayoffRows } from "@/lib/engine/legacy";
import type {
  BidOffer,
  ForwardGrowthRule,
  HedgeInputs,
  MarginRule,
  PayoffAnchor,
  PayoffRow,
  PositionType,
  PricingInputs,
  RateCapRule,
  RoundingDirection,
  StrikeSide,
  Underlying,
} from "@/lib/engine/types";

export type InputMode = "default" | "blank";

/** A payoff row as the desk edits it: any number may be blank (NaN). A blank Spread participation (null) takes the Coupon's rest. */
export type DeskRow = PayoffRow;

/** An option position as the desk edits it: the type may be unset and the strike blank (NaN). A null quantity is automatic. */
export type DeskPosition = { percent: number; type: PositionType | ""; side: StrikeSide | ""; quantity: number | null; bidOffer?: BidOffer };

/** The older strike fields: the Inputs page no longer edits them, Payoff Terms and Option Positions do. */
type OlderKeys = "decay" | "strikePercents" | "participations" | "floorUnits" | "strikeOptionTypes" | "strikeSides" | "bookMode" | "customLegs";
type ModelKeys =
  | "underlying"
  | "productName"
  | "payoffRows"
  | "payoffAnchor"
  | "positions"
  | "roundRupeeStrikes"
  | "startLevelDirection"
  | "startLevelOffset"
  | "startLevelOffsetBefore"
  | "marginRule"
  | "marginRate"
  | "marginFundingRate"
  | "marginOutstandingRatio"
  | "forwardGrowthRule"
  | "rateCapRule";

/**
 * Inputs as the desk edits them, in the Inputs page's sections: Product Terms, Payoff Terms (rows independent of the positions),
 * Option Positions (a free list), then the market and desk terms. The underlying and each position's type may be unset, and any
 * number may be blank (NaN).
 */
export type DeskInputs = Omit<PricingInputs, OlderKeys | ModelKeys> & {
  underlying: Underlying | "";
  productName: string;
  payoffRows: DeskRow[];
  payoffAnchor: PayoffAnchor;
  positions: DeskPosition[];
  roundRupeeStrikes: boolean;
  startLevelDirection: RoundingDirection;
  /** Points added to the rounded start level. */
  startLevelOffset: number;
  /** The points added before the rounding instead. */
  startLevelOffsetBefore: boolean;
  /** The Premium Growth Rate follows this month's Forward Sell Rate plus the spread until it is typed. */
  premiumRateAuto: boolean;
  marginRule: MarginRule;
  marginRate: number;
  marginFundingRate: number;
  marginOutstandingRatio: number;
  forwardGrowthRule: ForwardGrowthRule;
  rateCapRule: RateCapRule;
};

export const INPUT_MODES: Array<{ id: InputMode; label: string; subtitle: string }> = [
  { id: "default", label: "Default Values", subtitle: "Live Spot, Today's Date, Calculated Volatility And The Desk Terms" },
  { id: "blank", label: "Blank Inputs", subtitle: "Every Field Starts Empty For A Product Built From Scratch" },
];

/** The desk rules' Default Values: today's behaviour, G0's. The rates under a rule show only when that rule is picked. */
export const DEFAULT_RULES = {
  roundRupeeStrikes: true,
  startLevelDirection: "up",
  startLevelOffset: 0,
  startLevelOffsetBefore: false,
  marginRule: "mtmZeroRow",
  marginRate: 0.3,
  marginFundingRate: 0.03,
  marginOutstandingRatio: 0.25,
  forwardGrowthRule: "valuationMonth",
  rateCapRule: "lastCurvePoint",
} as const satisfies Partial<DeskInputs>;

/** The product's name when Default Values fills the page: a neutral label the desk types over. */
const DEFAULT_PRODUCT_NAME = "Structured Product";

/**
 * The older strike fields as the Inputs page edits the same product: Payoff Terms and Option Positions (legacyPayoffRows). Every
 * older field goes, so the run prices the rows; G0's rows price the very book its strike fields did.
 */
export function toDraft(inputs: HedgeInputs, productName = DEFAULT_PRODUCT_NAME): DeskInputs {
  const { rows, anchor, positions } = legacyPayoffRows(inputs);
  const { decay: _d, strikePercents: _k, participations: _p, floorUnits: _f, strikeOptionTypes: _t, strikeSides: _s, bookMode: _b, customLegs: _c, ...rest } = inputs;
  void [_d, _k, _p, _f, _t, _s, _b, _c];
  return {
    ...rest,
    ...DEFAULT_RULES,
    productName,
    premiumRateAuto: true,
    payoffRows: rows,
    payoffAnchor: anchor,
    // Every quantity and side follows the payoff, as the older strikes' saved sides did.
    positions: positions.map((p) => ({ ...p, side: "" })),
  };
}

/** Default Values: G0 as Payoff Terms and Option Positions, live spot, today's date. */
export function defaultDraft(options?: Parameters<typeof defaultInputs>[0]): DeskInputs {
  return toDraft(defaultInputs(options));
}

/** Every field empty: numbers NaN, dates and choices "", no payoff rows and no positions. Surface parameters stay with the market data. */
export function blankInputs(): DeskInputs {
  const base = defaultDraft({ valuationDate: "" });
  return {
    ...base,
    underlying: "",
    valuationDate: "",
    spot: NaN,
    hedgeStrike: NaN,
    hedgeStrikeAuto: true,
    nbfcRate: NaN,
    premiumRate: NaN,
    premiumRateAuto: false,
    marginGrowthRate: NaN,
    coupon: NaN,
    tenorDays: NaN,
    startLevelUplift: NaN,
    productName: "",
    payoffRows: [],
    payoffAnchor: { kind: "start", value: NaN },
    positions: [],
    expiryCount: NaN,
    expiryDates: [],
    hedgeExpiryIndex: null,
    notionalCr: NaN,
    transactionCost: NaN,
    issuanceCost: NaN,
    marginCost: NaN,
    marginRate: NaN,
    marginFundingRate: NaN,
    marginOutstandingRatio: NaN,
    dailyVol: NaN,
    dailyVolSource: "overridden",
    exposureMargin: NaN,
    futuresMargin: NaN,
    exchangeForwardRate: NaN,
    exchangeDiscountRate: NaN,
    stressedForwardRate: NaN,
    stressedDiscountRate: NaN,
    stressSigmas: NaN,
    stressDays: NaN,
    stressVolMultiplier: NaN,
    legVolOverrides: {},
    hedgeVolOverride: null,
  };
}

/** The underlying's name for labels, or "Underlying" while none is chosen. */
export function underlyingName(inputs: Pick<DeskInputs, "underlying">): string {
  return inputs.underlying || "Underlying";
}

/** Inputs the engine can price: the underlying and every position's Put, Call or Futures are chosen. */
export function isPriceable(inputs: DeskInputs): inputs is DeskInputs & PricingInputs {
  return inputs.underlying !== "" && inputs.positions.every((p) => p.type !== "");
}

/**
 * The inputs of a run as the Inputs page holds them: a draft as it is, or the older strike fields converted, as a run priced
 * from them (a script, a saved fixture) carries.
 */
export function draftOf(run: PricingInputs | DeskInputs): DeskInputs {
  if (Array.isArray(run.payoffRows) && Array.isArray(run.positions)) return run as DeskInputs;
  const inputs = run as PricingInputs;
  if (inputs.bookMode === "custom") {
    // The older Custom Option Book: no payoff rows, every leg a position with its quantity typed.
    const { decay: _d, strikePercents: _k, participations: _p, floorUnits: _f, strikeOptionTypes: _t, strikeSides: _s, bookMode: _b, customLegs, ...rest } = inputs;
    void [_d, _k, _p, _f, _t, _s, _b];
    const positions = (customLegs ?? []).map((l): DeskPosition => ({ percent: l.percent, type: l.optionType, side: l.side, quantity: l.quantity }));
    return { ...DEFAULT_RULES, ...rest, premiumRateAuto: false, productName: inputs.productName ?? "", payoffRows: [], payoffAnchor: { kind: "start", value: 0 }, positions } as DeskInputs;
  }
  return toDraft(inputs as HedgeInputs, inputs.productName ?? DEFAULT_PRODUCT_NAME);
}
