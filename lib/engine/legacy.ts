import type { OptionPosition, PayoffAnchor, PayoffRow, PricingInputs, SpreadInput, StrikeSide } from "@/lib/engine/types";

/**
 * The older strike fields (strikes, participations, coupon, decay, floor units) and their conversion to payoff rows. Kept apart
 * from the payoff engine so the defaults and the Inputs draft load without it.
 */

// Pricer!B19 = ROUND($B$5 × B17%, 0)
export function rupeeStrike(start: number, percent: number, round = true): number {
  return round ? Math.round((start * percent) / 100) : (start * percent) / 100;
}

// ------------------------------------------------------------------ older inputs: strikes, participations, decay

type LegacyTerms = Pick<PricingInputs, "strikePercents" | "participations" | "coupon" | "decay" | "floorUnits">;

export type DerivedTerms = {
  nSpreads: number;
  /** Bottom spread first: spread 1 runs from strike n+1 to strike n. */
  spreads: SpreadInput[];
  /** Summary C10: the top spread sell level. */
  target: number;
  /** Summary M10. */
  protection: number;
  /** Pricer AH17 = Z17 − 1: the outflow step below protection. */
  outflowWidth: number;
  /** Pricer AP17: the decay floor strike. */
  floorLevel: number;
  /** Which participations were derived rather than typed. */
  participationDerived: boolean[];
};

/** Every product term the older strike fields imply. */
export function deriveTerms(inputs: Pick<PricingInputs, "strikePercents" | "participations" | "coupon">): DerivedTerms {
  const k = inputs.strikePercents ?? [];
  const given = inputs.participations ?? [];
  const n = Math.max(0, k.length - 4);
  const raw: Array<{ buy: number; sell: number }> = [];
  for (let j = 0; j < n; j++) {
    // Summary G10, H10 and I10, J10: spread j runs from strike (n − j) up to strike (n − j − 1).
    raw.push({ buy: k[n - j]! / 100 - 1, sell: k[n - j - 1]! / 100 - 1 });
  }
  const participationDerived = raw.map((_, j) => j === n - 1 && given[j] == null);
  const parts = raw.map((_, j) => given[j] ?? 1);
  if (n > 0 && given[n - 1] == null) {
    // Summary L10 = (D10 − (H10 − G10) × K10) ÷ (J10 − I10): the top spread takes what is left of the coupon.
    let others = 0;
    for (let j = 0; j < n - 1; j++) others += (raw[j]!.sell - raw[j]!.buy) * parts[j]!;
    const width = raw[n - 1]!.sell - raw[n - 1]!.buy;
    parts[n - 1] = width > 0 ? (inputs.coupon - others) / width : NaN;
  }
  return {
    nSpreads: n,
    spreads: raw.map((s, j) => ({ ...s, participation: parts[j]! })),
    target: (k[0] ?? NaN) / 100 - 1,
    protection: 1 - (k[n + 1] ?? NaN) / 100,
    outflowWidth: ((k[n + 1] ?? NaN) - (k[n + 2] ?? NaN)) / 100,
    floorLevel: (k[n + 3] ?? NaN) / 100,
    participationDerived,
  };
}

/** Units per older strike: the change in the payoff's slope across it, from the strike levels given by `level`. */
function unitsAt(inputs: LegacyTerms, start: number, level: (i: number) => number): number[] {
  const terms = deriveTerms(inputs);
  const n = terms.nSpreads;
  const k = inputs.strikePercents ?? [];
  const decay = inputs.decay ?? NaN;
  const units = k.map(() => 0);
  // Pricer C13 and C14: the payout of each spread. Row 47: payout × start ÷ rupee width.
  terms.spreads.forEach((s, j) => {
    const sell = n - j - 1;
    const buy = n - j;
    const u = ((s.sell - s.buy) * s.participation * start) / (level(sell) - level(buy));
    units[sell]! -= u;
    units[buy]! += u;
  });
  // Pricer Z47 = −E14 × B5 ÷ (Z19 − AH19) − E12, with E14 = protection × decay: the slope across the outflow step.
  const outflowSlope = (terms.protection * decay * start) / (level(n + 1) - level(n + 2)) + decay;
  units[n + 1]! -= outflowSlope;
  units[n + 2]! += outflowSlope - decay;
  // Below the floor the slope is decay less the floor units: 1.60 − 1.00 = 0.60.
  units[n + 3]! += decay - (decay - (inputs.floorUnits ?? NaN));
  return units;
}

/** Older inputs, Pricer row 47: units per strike at the rounded rupee strikes, negative where the book sells. */
export function strikeUnits(inputs: LegacyTerms, start: number): number[] {
  return unitsAt(inputs, start, (i) => rupeeStrike(start, inputs.strikePercents![i]!));
}

/** Older inputs: the side each strike must take for the book to give the payoff: Sell where units are negative, Buy where positive. */
export function derivedSides(inputs: LegacyTerms): StrikeSide[] {
  return unitsAt(inputs, 100, (i) => inputs.strikePercents![i]!).map((u) => (u < 0 ? "S" : "B"));
}

/**
 * The older strike fields as payoff rows (§10 legacyPayoffRows): a Spread per spread, the protection Step from strike n + 2 to
 * n + 3 sized protection × decay, a Slope of the decay below protection and one of −floor units below the floor. The positions
 * are a Put or Call at each strike with its saved side, quantity automatic.
 */
export function legacyPayoffRows(inputs: PricingInputs): { rows: PayoffRow[]; anchor: PayoffAnchor; positions: OptionPosition[] } {
  const k = inputs.strikePercents ?? [];
  const n = k.length - 4;
  const given = inputs.participations ?? [];
  const terms = deriveTerms(inputs);
  const decay = inputs.decay ?? NaN;
  const rows: PayoffRow[] = [];
  for (let j = 0; j < n; j++) {
    rows.push({ kind: "spread", lower: k[n - j]!, upper: k[n - j - 1]!, participation: j === n - 1 ? (given[j] ?? null) : (given[j] ?? 1) });
  }
  rows.push({ kind: "step", level: k[n + 1]!, band: k[n + 1]! - k[n + 2]!, size: terms.protection * decay });
  rows.push({ kind: "slope", lower: 0, upper: k[n + 1]!, slope: decay });
  rows.push({ kind: "slope", lower: 0, upper: k[n + 3]!, slope: -(inputs.floorUnits ?? NaN) });
  // The return at the start level: 0, unless a spread starts below it.
  const anchor: PayoffAnchor = { kind: "start", value: legacyClientReturn(inputs, 0) };
  const positions: OptionPosition[] = k.map((percent, i) => ({
    percent,
    type: inputs.strikeOptionTypes?.[i] === "C" ? "C" : "P",
    side: inputs.strikeSides?.[i] ?? "",
    quantity: null,
  }));
  return { rows, anchor, positions };
}

/**
 * The older Product Description column K, each constant from the inputs: upside capped at the coupon, zero to the protection,
 * then decay with the floor, a 100% loss at most down to a 90% fall and the fall itself below.
 */
export function legacyClientReturn(inputs: PricingInputs, performance: number): number {
  const terms = deriveTerms(inputs);
  const decay = inputs.decay ?? NaN;
  const p = performance;
  if (p >= -terms.protection) {
    let up = 0;
    for (const s of terms.spreads) up += s.participation * Math.min(Math.max(p - s.buy, 0), s.sell - s.buy);
    return Math.min(inputs.coupon, up);
  }
  if (p >= -0.9) {
    const floorPerf = terms.floorLevel - 1;
    const extra = decay - (inputs.floorUnits ?? NaN);
    return Math.max(-1, Math.max(floorPerf * decay, p * decay) + Math.min(0, (p - floorPerf) * extra));
  }
  return p;
}

