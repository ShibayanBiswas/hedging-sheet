import {
  compilePayoff,
  fmtLevel,
  MAX_LEVEL,
  MAX_POSITION_QUANTITY,
  MAX_POSITIONS,
  positionPayoff,
  positionUnits,
  rolesAt,
  rowRange,
  spreadAmount,
  START_ANCHOR,
  type PayoffCurve,
  type PositionUnits,
  type ResolvedRow,
} from "@/lib/engine/payoff";
import type {
  PricingInputs,
  OptionPosition,
  PayoffAnchor,
  PayoffRow,
  PayoffSummary,
  SpreadInput,
  StrikeRole,
  StrikeSide,
  StrikeSlot,
  ValidationIssue,
} from "@/lib/engine/types";

export const MIN_SPREADS = 1;
/** Older inputs: up to 6 spreads, so the product has 5 to 10 strikes. */
export const MAX_SPREADS = 6;

const EPS = 1e-9;

/** Excel ROUNDUP(x, -2) for a positive step such as 100. */
function roundUpTo(x: number, step: number): number {
  if (!(step > 0)) return x;
  const q = x / step;
  const r = Math.round(q);
  // Tolerate float noise so an exact multiple is not pushed to the next step.
  return (Math.abs(q - r) < 1e-9 ? r : Math.ceil(q)) * step;
}

/** Excel QUOTIENT(x, step) × step for a positive step. */
function roundDownTo(x: number, step: number): number {
  if (!(step > 0)) return x;
  const q = x / step;
  const r = Math.round(q);
  return (Math.abs(q - r) < 1e-9 ? r : Math.floor(q)) * step;
}

/**
 * Pricer!B5 = ROUNDUP('Summary Sheet'!D3 × (1 + uplift), -2) by default. The workbooks round down and add points instead:
 * QUOTIENT($B$2, 100) × 100 + 100 is round down with an offset of 100.
 */
export function startLevel(
  inputs: Pick<PricingInputs, "spot" | "startLevelUplift" | "startLevelRounding"> & Partial<Pick<PricingInputs, "startLevelDirection" | "startLevelOffset">>,
): number {
  const raw = inputs.spot * (1 + inputs.startLevelUplift);
  const rounded = inputs.startLevelDirection === "down" ? roundDownTo(raw, inputs.startLevelRounding) : roundUpTo(raw, inputs.startLevelRounding);
  return rounded + (Number.isFinite(inputs.startLevelOffset) ? inputs.startLevelOffset! : 0);
}

export function spreadCount(inputs: Pick<PricingInputs, "strikePercents">): number {
  return (inputs.strikePercents ?? []).length - 4;
}

// Pricer!B19 = ROUND($B$5 × B17%, 0)
export function rupeeStrike(start: number, percent: number, round = true): number {
  return round ? Math.round((start * percent) / 100) : (start * percent) / 100;
}

/** Strike % from a typed rupee Strike Level, to 4 decimals; the % stays the source of truth. */
export function percentFromLevel(level: number, start: number): number {
  return Math.round((level / start) * 100 * 1e4) / 1e4;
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
function legacyClientReturn(inputs: PricingInputs, performance: number): number {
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

/** The older inputs' checks. Each carries a code and a fix for the popup. */
function validateLegacy(inputs: PricingInputs): ValidationIssue[] {
  const errors: ValidationIssue[] = [];
  const k = inputs.strikePercents ?? [];
  const n = k.length - 4;
  if (n < MIN_SPREADS || n > MAX_SPREADS) {
    errors.push({
      field: "spreads",
      code: "spread-count",
      message: `There are ${k.length} strikes. The product needs ${MIN_SPREADS + 4} to ${MAX_SPREADS + 4} strikes, which is ${MIN_SPREADS} to ${MAX_SPREADS} spreads.`,
      fix: `Use ${MIN_SPREADS} to ${MAX_SPREADS} spreads.`,
    });
    return errors;
  }
  k.forEach((v, i) => {
    if (!(Number.isFinite(v) && v > 0)) {
      errors.push({
        field: `strikes.${i}`,
        code: "strike-positive",
        message: `Strike ${i + 1} is ${Number.isFinite(v) ? v : "blank"}. Every strike must be above zero.`,
        fix: `Enter Strike ${i + 1} as a % of the start level, such as 85.`,
      });
    }
  });
  for (let i = 1; i < k.length; i++) {
    if (Number.isFinite(k[i]) && Number.isFinite(k[i - 1]) && !(k[i]! < k[i - 1]!)) {
      errors.push({
        field: `strikes.${i}`,
        code: "strike-order",
        message: `Strike ${i + 1} at ${k[i]}% is not below Strike ${i} at ${k[i - 1]}%. Strikes must be strictly descending.`,
        fix: `Lower Strike ${i + 1} or raise Strike ${i} so each strike sits below the one before it.`,
      });
    }
  }
  if (errors.length) return errors;

  // Strictly descending strikes put every Sell Level above its Buy Level and the floor below the outflow strike.
  const terms = deriveTerms(inputs);
  terms.spreads.forEach((s, j) => {
    if (!(s.participation > 0)) {
      if (j === terms.nSpreads - 1 && terms.participationDerived[j]) {
        const lower = terms.spreads.slice(0, j).reduce((a, x) => a + (x.sell - x.buy) * x.participation, 0);
        errors.push({
          field: "coupon",
          code: "coupon-unreachable",
          message: `The lower spreads already pay ${(lower * 100).toFixed(2)}%, so the Coupon of ${(inputs.coupon * 100).toFixed(2)}% cannot be reached with a top spread participation above zero.`,
          fix: "Raise the Coupon, or lower the participation of the lower spreads.",
        });
      } else {
        errors.push({
          field: `spreads.${j}`,
          code: "participation",
          message: `Spread ${j + 1} has a Participation Rate of ${Number.isFinite(s.participation) ? s.participation.toFixed(2) : "blank"}. It must be above zero.`,
          fix: `Enter a Participation Rate above zero for Spread ${j + 1}.`,
        });
      }
    }
  });
  const reach = terms.spreads.reduce((a, s) => a + (s.sell - s.buy) * s.participation, 0);
  if (Number.isFinite(reach) && reach > inputs.coupon + 1e-9 && !terms.participationDerived[terms.nSpreads - 1]) {
    errors.push({
      field: `participations.${terms.nSpreads - 1}`,
      code: "coupon-exceeded",
      message: `The Spreads Pay ${(reach * 100).toFixed(2)}%, Above The Coupon Of ${(inputs.coupon * 100).toFixed(2)}%`,
      fix: "Reset the top spread participation to derived, or lower it.",
    });
  }
  if (Number.isFinite(reach) && reach < inputs.coupon - 1e-9) {
    errors.push({
      field: "coupon",
      code: "coupon-unreachable",
      message: `The spreads pay at most ${(reach * 100).toFixed(2)}%, so the Coupon of ${(inputs.coupon * 100).toFixed(2)}% cannot be reached.`,
      fix: "Reset the top spread participation to derived, raise a participation, or lower the Coupon.",
    });
  }
  if (!(terms.protection >= 0 && terms.protection < 1)) {
    errors.push({
      field: "protection",
      code: "protection",
      message: `The protection strike at ${k[n + 1]}% must sit at or below 100% of the start level.`,
      fix: "Set Protection from 0%, for no protection, up to below 100%, such as 15%.",
    });
  }
  if (!errors.length) {
    derivedSides(inputs).forEach((want, i) => {
      const chosen = inputs.strikeSides?.[i];
      if (chosen && chosen !== want) {
        errors.push({
          field: `strikeSides.${i}`,
          code: "strike-side",
          message: `This Strike Must Be A ${want === "B" ? "Buy" : "Sell"} To Give The Product Payoff`,
          fix: `Set Strike ${i + 1} to ${want === "B" ? "Buy" : "Sell"}.`,
        });
      }
    });
  }
  if ((inputs.floorUnits ?? NaN) > (inputs.decay ?? NaN)) {
    errors.push({
      field: "floorUnits",
      code: "floor-units",
      message: `A Decay Reduction Below Floor of ${inputs.floorUnits} exceeds the Decay of ${inputs.decay}, which would turn the payoff upward below the floor.`,
      fix: "Keep the Decay Reduction Below Floor at or below the Decay.",
    });
  }
  return errors;
}

// ------------------------------------------------------------------ the payoff and its positions

export type ResolvedPayoff = {
  rows: PayoffRow[];
  anchor: PayoffAnchor;
  positions: OptionPosition[];
  /** Compiled from the older strike fields: their checks, Product Description and titles apply. */
  legacy: boolean;
  /** No payoff rows: the positions are the product, as the Custom Option Book was, and the pots return the notional. */
  bookOnly: boolean;
};

/** Payoff Terms and Option Positions from the inputs: the rows as typed, or the older fields converted. */
export function resolvePayoff(inputs: PricingInputs): ResolvedPayoff {
  if (inputs.payoffRows || inputs.positions) {
    const rows = inputs.payoffRows ?? [];
    return { rows, anchor: inputs.payoffAnchor ?? START_ANCHOR, positions: inputs.positions ?? [], legacy: false, bookOnly: rows.length === 0 };
  }
  if (inputs.bookMode === "custom") {
    // Older Custom Option Book: empty Payoff Terms and every quantity typed.
    const positions = (inputs.customLegs ?? []).map((l): OptionPosition => ({ percent: l.percent, type: l.optionType, side: l.side, quantity: l.quantity }));
    return { rows: [], anchor: START_ANCHOR, positions, legacy: false, bookOnly: true };
  }
  return { ...legacyPayoffRows(inputs), legacy: true, bookOnly: false };
}

/** No payoff rows: the positions alone are the product. */
export function isBookOnly(inputs: PricingInputs): boolean {
  return resolvePayoff(inputs).bookOnly;
}

const roundStrikes = (inputs: Pick<PricingInputs, "roundRupeeStrikes">) => inputs.roundRupeeStrikes !== false;

export type PayoffModel = {
  resolved: ResolvedPayoff;
  curve: PayoffCurve;
  units: PositionUnits;
  start: number;
};

const modelCache = new WeakMap<PricingInputs, Map<number, PayoffModel>>();

/** The payoff curve and the units of every position at a start level. */
export function payoffModel(inputs: PricingInputs, start: number): PayoffModel {
  const byStart = modelCache.get(inputs) ?? new Map<number, PayoffModel>();
  const hit = byStart.get(start);
  if (hit) return hit;
  const resolved = resolvePayoff(inputs);
  const curve = compilePayoff(resolved.rows, resolved.anchor, inputs.coupon, start, roundStrikes(inputs));
  const units = positionUnits(curve, resolved.positions, resolved.bookOnly, resolved.legacy);
  const model = { resolved, curve, units, start };
  byStart.set(start, model);
  modelCache.set(inputs, byStart);
  return model;
}

/** The start level, or 100 where the spot is not in yet: the term sheet does not depend on it. */
function anyStart(inputs: PricingInputs): number {
  const s = startLevel(inputs);
  return Number.isFinite(s) && s > 0 ? s : 1e6;
}

/**
 * The option book, one slot per position at its rupee strike. Units follow the payoff rule; a call where the payoff wants a
 * put carries a futures leg, so it replicates the put's payoff. With no payoff rows the typed quantities are the book.
 */
export function buildStrikes(inputs: PricingInputs, start: number): StrikeSlot[] {
  const { resolved, curve, units } = payoffModel(inputs, start);
  return resolved.positions.map((p, i) => {
    const u = units.units[i]!;
    const roles: StrikeRole[] = resolved.bookOnly ? ["leg"] : rolesAt(curve.rows, p.percent);
    return {
      percent: p.percent,
      strike: rupeeStrike(start, p.percent, roundStrikes(inputs)),
      roles,
      units: u,
      optionType: p.type,
      side: u < 0 ? "S" : "B",
      ...(p.bidOffer ? { bidOffer: p.bidOffer } : {}),
      parityFutures: units.parityFutures && p.type === "C",
      overridden: p.quantity != null,
    };
  });
}

/**
 * A − 1, the cash part: what the pots pay on top of the option book, and so the goal seek's target. The book is
 * A + B·s + Σ units × payoff at expiry, and A = V(1) − B − Σ units × payoff at the start level. With no payoff rows it is 0.
 * For the older inputs it is the sum of the spreads' payouts.
 */
export function cashPart(inputs: PricingInputs, strikes: StrikeSlot[], start: number): number {
  const { resolved, curve, units } = payoffModel(inputs, start);
  if (resolved.bookOnly) return 0;
  if (resolved.legacy) return upsideCash(deriveTerms(inputs));
  let a = curve.bookValue(1) - units.residualFutures;
  for (const slot of strikes) a -= slot.units * positionPayoff(slot.optionType, slot.parityFutures, slot.strike / start, 1);
  return a - 1;
}

/** Older inputs: the spreads' payouts, paid in cash at maturity on top of the option book. */
export function upsideCash(terms: DerivedTerms): number {
  return terms.spreads.reduce((acc, s) => acc + (s.sell - s.buy) * s.participation, 0);
}

/**
 * Client return at a performance level. Payoff Terms: the term sheet's return, each Spread over its % width and each Step a
 * drop just below its level. The older inputs keep their Product Description column K. With no payoff rows the book's own
 * payoff, each position at its typed level.
 */
export function clientReturn(inputs: PricingInputs, performance: number): number {
  const resolved = resolvePayoff(inputs);
  if (resolved.legacy) return legacyClientReturn(inputs, performance);
  const model = payoffModel(inputs, anyStart(inputs));
  if (resolved.bookOnly) {
    const s = 1 + performance;
    return resolved.positions.reduce((acc, p, i) => acc + model.units.units[i]! * positionPayoff(p.type, false, p.percent / 100, s), 0);
  }
  return model.curve.termReturn(1 + performance);
}

/** Client return the option book pays: A + B·s + every position at expiry, a parity call as its put. */
export function bookReturn(inputs: PricingInputs, strikes: StrikeSlot[], start: number, performance: number): number {
  const s = 1 + performance;
  const cash = cashPart(inputs, strikes, start);
  const { units } = payoffModel(inputs, start);
  return strikes.reduce((acc, slot) => acc + slot.units * positionPayoff(slot.optionType, slot.parityFutures, slot.strike / start, s), cash + units.residualFutures * (s - 1));
}

/**
 * Largest gap between the payoff and the option book at every kink, half a point either side, and every 1%. The older inputs
 * compare with their Product Description column K, skipping the outflow band the book spreads the protection drop over;
 * Payoff Terms compare with the payoff on the rupee strikes, which spreads it the same way. With no payoff rows the book is the payoff.
 */
export function payoffBookGap(inputs: PricingInputs, strikes: StrikeSlot[], start: number): number {
  const { resolved, curve } = payoffModel(inputs, start);
  if (resolved.bookOnly) return 0;
  const points = new Set<number>();
  for (const k of strikes) {
    const p = k.strike / start - 1;
    points.add(p);
    points.add(p + 0.005);
    points.add(p - 0.005);
  }
  if (resolved.legacy) {
    const terms = deriveTerms(inputs);
    for (let p = -0.89; p <= terms.target + 0.2; p += 0.01) points.add(Math.round(p * 1e6) / 1e6);
    const lo = -terms.protection - terms.outflowWidth;
    const hi = -terms.protection;
    let gap = 0;
    for (const p of points) {
      if (p > lo - 1e-9 && p < hi) continue;
      gap = Math.max(gap, Math.abs(bookReturn(inputs, strikes, start, p) - clientReturn(inputs, p)));
    }
    return gap;
  }
  for (const k of curve.kinks) {
    const p = curve.rupee(k) / start - 1;
    points.add(p);
    points.add(p + 0.005);
    points.add(p - 0.005);
  }
  const top = Math.max(1, ...curve.kinks.map((k) => k / 100)) + 0.2;
  for (let j = 5; j <= Math.round(top * 100); j++) points.add(j / 100 - 1);
  let gap = 0;
  for (const p of points) {
    if (!(p > -1)) continue;
    gap = Math.max(gap, Math.abs(bookReturn(inputs, strikes, start, p) - (curve.bookValue(1 + p) - 1)));
  }
  return gap;
}

// Product Description L32 = RATE(D41 ÷ 365, 0, −1, 1 + K32)
export function preTaxIrr(clientReturnValue: number, tenorDays: number): number {
  const fv = 1 + clientReturnValue;
  if (fv <= 0) return -1;
  return fv ** (365 / tenorDays) - 1;
}

/**
 * Payoff levels. The older inputs: every strike, protection, protection less 0.01, zero, and every 5 percent from −50% to 10
 * points past the top strike. Payoff Terms: every kink and position, the point just below each Step, zero, and every 5 percent
 * from −50% (or 10 points below the lowest) to 10 points past the highest. With no payoff rows: every position, zero, and every
 * 5 percent from −50% or 10 points below the lowest position to +50% or 10 points above the highest.
 */
export function payoffLevels(inputs: PricingInputs, strikes: StrikeSlot[]): number[] {
  const set = new Set<number>();
  const key = (x: number) => Math.round(x * 1e6) / 1e6;
  const resolved = resolvePayoff(inputs);
  if (resolved.bookOnly) {
    const levels = strikes.map((s) => s.percent / 100 - 1);
    for (const x of levels) set.add(key(x));
    set.add(0);
    const lo = Math.ceil(Math.min(-0.5, Math.min(...levels) - 0.1) * 20 - 1e-9);
    const hi = Math.floor(Math.max(0.5, Math.max(...levels) + 0.1) * 20 + 1e-9);
    for (let j = lo; j <= hi; j++) set.add(key(j / 20));
    return [...set].sort((a, b) => b - a);
  }
  if (resolved.legacy) {
    const terms = deriveTerms(inputs);
    for (const s of strikes) set.add(key(s.percent / 100 - 1));
    set.add(key(-terms.protection));
    set.add(key(-terms.protection - 0.0001));
    set.add(0);
    const top = Math.max(...strikes.map((s) => s.percent / 100 - 1)) + 0.1;
    for (let x = -0.5; x <= top + 1e-9; x += 0.05) set.add(key(x));
    return [...set].sort((a, b) => b - a);
  }
  const { curve } = payoffModel(inputs, anyStart(inputs));
  const levels = [...curve.kinks, ...strikes.map((s) => s.percent)].map((x) => x / 100 - 1);
  for (const x of levels) set.add(key(x));
  for (const row of curve.rows) if (row.kind === "step") set.add(key(row.level / 100 - 1 - 0.0001));
  set.add(0);
  const lo = Math.max(-1, Math.min(-0.5, Math.min(...levels) - 0.1));
  const hi = Math.max(...levels, 0) + 0.1;
  for (let j = Math.ceil(lo * 20 - 1e-9); j <= Math.floor(hi * 20 + 1e-9); j++) set.add(key(j / 20));
  return [...set].filter((x) => x >= -1).sort((a, b) => b - a);
}

// ------------------------------------------------------------------ the payoff in words: what the outputs show

/** Largest positive term sheet slope below the start level, steps aside: the leverage. NaN when the payoff has none. */
function downsideSlope(curve: PayoffCurve): number {
  let best = NaN;
  curve.breaks.forEach((b, i) => {
    if (b >= 100 - EPS) return;
    const slope = curve.termSlopes[i]!;
    if (slope > EPS && !(slope <= best)) best = slope;
  });
  return best;
}

/** The decay floor: the highest level below 100% where a falling Slope row ends, as a fraction of start; NaN with none. */
function floorOf(curve: PayoffCurve): number {
  const ends = curve.rows.flatMap((r) => (r.kind === "slope" && r.slope < 0 ? [r.lower, r.upper ?? Infinity] : [])).filter((x) => x > 0 && x < 100);
  return ends.length ? Math.max(...ends) / 100 : NaN;
}

/** 1 − the lowest level down to which the return at the start level holds: 15% for G0. */
function protectionOf(curve: PayoffCurve): number {
  const r1 = curve.termReturn(1);
  const below = curve.breaks.filter((b) => b < 100 - EPS).sort((a, b) => b - a);
  let level = 100;
  for (const b of below) {
    // The return must hold on the whole range from b up to the level found so far, and at b itself.
    const mid = (b + level) / 2 / 100;
    if (Math.abs(curve.termReturn(mid) - r1) > EPS || Math.abs(curve.termReturn(b / 100) - r1) > EPS) break;
    level = b;
  }
  return 1 - level / 100;
}

/** The highest level, % of start, at or below which the client loses everything; NaN when the loss never reaches 100%. */
function totalLossLevel(curve: PayoffCurve): number {
  const levels = [...curve.breaks].sort((a, b) => b - a);
  for (let i = 0; i < levels.length; i++) {
    const hi = levels[i]! / 100;
    const lo = (levels[i + 1] ?? 0) / 100;
    const rLo = curve.termReturn(lo);
    if (!(rLo <= -1 + EPS)) continue;
    const rHi = curve.termReturn(hi - 1e-12);
    if (rHi <= -1 + EPS) return hi * 100;
    // Linear between the two ends.
    return (lo + ((-1 - rLo) / (rHi - rLo)) * (hi - lo)) * 100;
  }
  return NaN;
}

/**
 * The Coupon's check: the return the upside spreads reach, at the top of the highest Spread whose participation is blank or
 * above zero; with no such Spread, the return on the top plateau. It does not move when a give-back is replicated with puts
 * rather than calls, and in every saved workbook it equals the cash part A − 1.
 */
function couponReach(curve: PayoffCurve): number {
  const up = curve.rows.filter((r): r is Extract<ResolvedRow, { kind: "spread" }> => r.kind === "spread" && (r.derived || r.participation > 0));
  if (up.length) return curve.termReturn(Math.max(...up.map((r) => r.upper)) / 100);
  if (Math.abs(curve.sigmaInf) > EPS) return NaN;
  return curve.termReturn((curve.breaks[curve.breaks.length - 1] ?? 100) / 100 + 1);
}

/** What a payoff's rows say on their own, before any position: protection, the 100% loss, the Coupon's reach and the range. */
export function curveFacts(curve: PayoffCurve): { protection: number; totalLossLevel: number; couponReach: number; maxReturn: number | null; minReturn: number; leverage: number; floorLevel: number } {
  const grid = Array.from({ length: 501 }, (_, j) => curve.termReturn(j / 100));
  return {
    protection: protectionOf(curve),
    totalLossLevel: totalLossLevel(curve),
    couponReach: couponReach(curve),
    maxReturn: curve.sigmaInf > EPS ? null : Math.max(...grid),
    minReturn: curve.sigmaInf < -EPS ? -Infinity : Math.min(...grid),
    leverage: downsideSlope(curve),
    floorLevel: floorOf(curve),
  };
}

/** What the outputs show of the payoff, whichever way it was entered. */
export function payoffSummary(inputs: PricingInputs, strikes: StrikeSlot[], start: number): PayoffSummary {
  const { resolved, curve, units } = payoffModel(inputs, start);
  const cash = cashPart(inputs, strikes, start);
  const spreads = curve.rows.filter((r): r is Extract<ResolvedRow, { kind: "spread" }> => r.kind === "spread");
  const steps = curve.rows.filter((r): r is Extract<ResolvedRow, { kind: "step" }> => r.kind === "step");
  if (resolved.bookOnly) {
    return {
      bookOnly: true,
      legacy: false,
      rows: [],
      kinks: [],
      cashPart: 0,
      residualFutures: 0,
      topSlope: null,
      protection: null,
      protectionLoss: null,
      totalLossLevel: null,
      leverage: null,
      targetLevel: null,
      floorLevel: null,
      couponReach: null,
      maxReturn: null,
      spreads: [],
    };
  }
  const terms = resolved.legacy ? deriveTerms(inputs) : null;
  const grid = Array.from({ length: 501 }, (_, j) => curve.termReturn(j / 100));
  const top = curve.kinks[curve.kinks.length - 1];
  const finite = (x: number) => (Number.isFinite(x) ? x : null);
  return {
    bookOnly: false,
    legacy: resolved.legacy,
    rows: curve.rows.map((r) => (r.kind === "spread" ? { kind: "spread", lower: r.lower, upper: r.upper, participation: r.participation, derived: r.derived } : r)),
    kinks: [...curve.kinks].reverse(),
    cashPart: cash,
    residualFutures: units.residualFutures,
    topSlope: curve.sigmaInf,
    protection: finite(terms ? terms.protection : protectionOf(curve)),
    protectionLoss: finite(terms ? terms.protection * (inputs.decay ?? NaN) : steps.length ? steps.reduce((a, s) => a + s.size, 0) : NaN),
    totalLossLevel: finite(totalLossLevel(curve)),
    leverage: finite(terms ? (inputs.decay ?? NaN) : downsideSlope(curve)),
    targetLevel: finite(terms ? terms.target : top != null ? top / 100 - 1 : NaN),
    floorLevel: finite(terms ? terms.floorLevel : floorOf(curve)),
    couponReach: finite(couponReach(curve)),
    maxReturn: curve.sigmaInf > EPS ? null : finite(Math.max(...grid)),
    spreads: spreads.map((s) => ({ lower: s.lower, upper: s.upper, participation: s.participation, derived: s.derived, amount: spreadAmount(s) })),
  };
}

// ------------------------------------------------------------------ checks

const rowName = (i: number) => `Row ${i + 1}`;
const positive = (x: number) => Number.isFinite(x) && x > 0;

/** Payoff Terms and Option Positions checks, §12. */
function validatePayoff(inputs: PricingInputs, resolved: ResolvedPayoff): ValidationIssue[] {
  const errors: ValidationIssue[] = [];
  const { rows, positions } = resolved;
  if (!rows.length && !positions.length) {
    return [{ field: "positions", code: "positions-empty-payoff-empty", message: "Add Payoff Rows Or Option Positions", fix: "Add a payoff row and press Positions From Payoff, or add a position with its quantity typed." }];
  }
  if (positions.length > MAX_POSITIONS) {
    errors.push({ field: "positionCount", code: "leg-count", message: `There Are ${positions.length} Option Positions; Use 1 To ${MAX_POSITIONS}`, fix: `Remove positions until there are ${MAX_POSITIONS} or fewer.` });
  }
  // Rows.
  const blanks = rows.map((r, i) => (r.kind === "spread" && r.participation == null ? i : -1)).filter((i) => i >= 0);
  rows.forEach((row, i) => {
    const f = (k: string) => `payoffRows.${i}.${k}`;
    if (row.kind === "spread") {
      if (!(positive(row.lower) && row.lower <= MAX_LEVEL)) errors.push({ field: f("lower"), code: "row-range", message: `${rowName(i)} Lower Must Be Above 0% And At Most ${MAX_LEVEL}%`, fix: `Enter ${rowName(i)} Lower as a % of the start level, such as 125.` });
      if (!(positive(row.upper) && row.upper <= MAX_LEVEL)) errors.push({ field: f("upper"), code: "row-range", message: `${rowName(i)} Upper Must Be Above 0% And At Most ${MAX_LEVEL}%`, fix: `Enter ${rowName(i)} Upper as a % of the start level, such as 137.` });
      else if (positive(row.lower) && !(row.upper > row.lower)) errors.push({ field: f("upper"), code: "row-range", message: `${rowName(i)} Upper Must Be Above Lower`, fix: `Swap ${rowName(i)}'s Lower and Upper, or raise its Upper.` });
      if (row.participation != null && !Number.isFinite(row.participation)) errors.push({ field: f("participation"), code: "row-participation", message: `${rowName(i)} Participation Is Blank`, fix: "Type a participation, or leave it to the Coupon." });
    } else if (row.kind === "slope") {
      if (!(Number.isFinite(row.lower) && row.lower >= 0 && row.lower < MAX_LEVEL)) errors.push({ field: f("lower"), code: "row-range", message: `${rowName(i)} Lower Must Be From 0% To Below ${MAX_LEVEL}%`, fix: `Enter ${rowName(i)} Lower, such as 0.` });
      if (row.upper != null && !(Number.isFinite(row.upper) && row.upper <= MAX_LEVEL)) errors.push({ field: f("upper"), code: "row-range", message: `${rowName(i)} Upper Must Be At Most ${MAX_LEVEL}%, Or Blank For No Limit`, fix: `Enter ${rowName(i)} Upper, or clear it.` });
      else if (row.upper != null && Number.isFinite(row.lower) && !(row.upper > row.lower)) errors.push({ field: f("upper"), code: "row-range", message: `${rowName(i)} Upper Must Be Above Lower`, fix: `Swap ${rowName(i)}'s Lower and Upper, or clear the Upper for no limit.` });
      if (!Number.isFinite(row.slope)) errors.push({ field: f("slope"), code: "row-slope", message: `${rowName(i)} Slope Is Blank`, fix: "Type the slope, such as 1.6." });
    } else {
      if (!(positive(row.level) && row.level <= MAX_LEVEL)) errors.push({ field: f("level"), code: "row-range", message: `${rowName(i)} Level Must Be Above 0% And At Most ${MAX_LEVEL}%`, fix: `Enter ${rowName(i)} Level, such as 85.` });
      if (!positive(row.band)) errors.push({ field: f("band"), code: "row-range", message: `${rowName(i)} Band Must Be Above 0 Points`, fix: "Enter the band, such as 1." });
      else if (positive(row.level) && !(row.level - row.band > 0)) errors.push({ field: f("band"), code: "row-range", message: `${rowName(i)} Band Must End Above 0%`, fix: `Make ${rowName(i)}'s Band smaller than its Level.` });
      if (!Number.isFinite(row.size)) errors.push({ field: f("size"), code: "row-size", message: `${rowName(i)} Size Is Blank`, fix: "Type the drop, such as 0.24 for 15% protection at 1.6 decay." });
    }
  });
  if (blanks.length > 1) {
    errors.push({ field: `payoffRows.${blanks[1]}.participation`, code: "row-participation-derived", message: "Only One Spread Can Take Its Participation From The Coupon", fix: "Type the participation of every other Spread." });
  } else if (blanks.length === 1 && !Number.isFinite(inputs.coupon)) {
    errors.push({ field: "coupon", code: "row-participation-derived", message: `${rowName(blanks[0]!)} Takes Its Participation From The Coupon, But The Coupon Is Blank`, fix: "Type the Coupon, or the Spread's participation." });
  }
  const anchor = resolved.anchor;
  if (rows.length && !Number.isFinite(anchor.value)) errors.push({ field: "payoffAnchor.value", code: "anchor", message: "The Payoff Anchor Is Blank", fix: "Type the return at the start level, such as 0%." });
  // Positions.
  positions.forEach((p, i) => {
    const f = (k: string) => `positions.${i}.${k}`;
    if (!(positive(p.percent) && p.percent <= MAX_LEVEL)) {
      errors.push({ field: f("percent"), code: "strike-positive", message: `Position ${i + 1} Strike Must Be Above 0% And At Most ${MAX_LEVEL}%`, fix: `Enter Position ${i + 1} as a % of the start level, such as 85.` });
    }
    if (p.type !== "P" && p.type !== "C" && p.type !== "F") errors.push({ field: f("type"), code: "leg-type", message: `Position ${i + 1} Has No Put, Call Or Futures`, fix: `Pick Put, Call or Futures for Position ${i + 1}.` });
    if (p.side !== "" && p.side !== "B" && p.side !== "S") errors.push({ field: f("side"), code: "leg-side", message: `Position ${i + 1} Has No Buy Or Sell`, fix: `Pick Buy or Sell for Position ${i + 1}.` });
    if (p.quantity != null && !(positive(p.quantity) && p.quantity <= MAX_POSITION_QUANTITY)) {
      errors.push({
        field: f("quantity"),
        code: "quantity",
        message: `Position ${i + 1} Quantity Is ${Number.isFinite(p.quantity) ? p.quantity : "Blank"}: A Typed Quantity Must Be Above 0 And At Most ${MAX_POSITION_QUANTITY}; Buy Or Sell Gives The Sign`,
        fix: `Enter a quantity above zero for Position ${i + 1}, such as 1, or turn its Override off.`,
      });
    }
  });
  if (errors.length) return errors;

  // Rules across rows, once each row is in.
  const start = anyStart(inputs);
  const round = roundStrikes(inputs);
  rows.forEach((row, i) => {
    if (row.kind === "slope") return;
    const [lo, hi] = rowRange(row);
    if (!(rupeeStrike(start, hi, round) - rupeeStrike(start, lo, round) > 0)) {
      errors.push({
        field: `payoffRows.${i}.${row.kind === "spread" ? "upper" : "band"}`,
        code: "rupee-width",
        message: `${row.kind === "spread" ? "Spread" : "Step"} ${fmtLevel(lo)}–${fmtLevel(hi)} Is Under One Point Wide At This Start Level`,
        fix: "Widen the row so its two ends round to different rupee strikes.",
      });
    }
  });
  if (errors.length) return errors;
  const { curve, units } = payoffModel(inputs, start);
  if (rows.length) {
    if (anchor.kind === "plateau" && Math.abs(curve.sigmaInf) > EPS) {
      errors.push({ field: "payoffAnchor.kind", code: "anchor", message: "The Payoff Has No Top Plateau: It Keeps Moving Above Its Last Row", fix: "Anchor the payoff at the start level instead." });
    }
    const derived = curve.rows.findIndex((r) => r.kind === "spread" && r.derived);
    if (derived >= 0) {
      const row = curve.rows[derived] as Extract<ResolvedRow, { kind: "spread" }>;
      if (!(row.participation > 0)) {
        // What the other rows reach at the top of this spread, its own participation aside.
        const others = curve.termReturn(row.upper / 100) - spreadAmount(row);
        errors.push({
          field: "coupon",
          code: "coupon-unreachable",
          message: Number.isFinite(others)
            ? `The Other Rows Already Pay ${(others * 100).toFixed(2)}% At ${fmtLevel(row.upper)}, So The Coupon Of ${(inputs.coupon * 100).toFixed(2)}% Leaves ${rowName(derived)} No Participation Above Zero`
            : `The Coupon Cannot Set ${rowName(derived)}'s Participation: The Return At ${fmtLevel(row.upper)} Does Not Depend On It`,
          fix: "Raise the Coupon, or lower the participation of the other spreads.",
        });
      }
    } else if (Number.isFinite(inputs.coupon)) {
      const reach = couponReach(curve);
      if (Number.isFinite(reach) && reach > inputs.coupon + EPS) {
        errors.push({ field: "coupon", code: "coupon-exceeded", message: `The Payoff Pays ${(reach * 100).toFixed(2)}%, Above The Coupon Of ${(inputs.coupon * 100).toFixed(2)}%`, fix: "Lower a participation, or set the Coupon to what the payoff pays." });
      } else if (Number.isFinite(reach) && reach < inputs.coupon - EPS) {
        errors.push({ field: "coupon", code: "coupon-unreachable", message: `The Payoff Pays At Most ${(reach * 100).toFixed(2)}%, So The Coupon Of ${(inputs.coupon * 100).toFixed(2)}% Cannot Be Reached`, fix: "Raise a participation, leave one Spread's participation blank, or lower the Coupon." });
      }
    }
  }
  errors.push(...units.errors);
  // A Buy Or Sell typed against the payoff's sign, on a position whose quantity comes from the payoff.
  positions.forEach((p, i) => {
    if (p.quantity != null || !p.side) return;
    const u = units.units[i]!;
    const want: StrikeSide | "" = u < -EPS ? "S" : u > EPS ? "B" : "";
    if (want && want !== p.side) {
      errors.push({ field: `positions.${i}.side`, code: "strike-side", message: `This Position Must Be A ${want === "B" ? "Buy" : "Sell"} To Give The Payoff`, fix: `Set Position ${i + 1} to ${want === "B" ? "Buy" : "Sell"}.` });
    }
  });
  return errors;
}

/** Edge cases that block pricing. Each carries a code and a fix for the popup. */
export function validateStructure(inputs: PricingInputs): ValidationIssue[] {
  const resolved = resolvePayoff(inputs);
  if (resolved.legacy) return validateLegacy(inputs);
  return validatePayoff(inputs, resolved);
}

/** Warnings that do not block pricing: positions at no kink, and typed quantities that move the book off the payoff. */
export function structureWarnings(inputs: PricingInputs, strikes: StrikeSlot[], start: number): ValidationIssue[] {
  const { resolved, units } = payoffModel(inputs, start);
  if (resolved.legacy) return [];
  const out = [...units.warnings];
  if (!resolved.bookOnly && resolved.positions.some((p) => p.quantity != null)) {
    const gap = payoffBookGap(inputs, strikes, start);
    if (gap > EPS) {
      out.push({ field: "positions", code: "payoff-book-gap", message: `The Typed Quantities Move The Book Up To ${(gap * 100).toFixed(4)}% Off The Payoff`, fix: "Turn the Override off on the positions the payoff sets, or match the rows to the book." });
    }
  }
  return out;
}

/**
 * The fall at which the client loses 100%, when that happens before a 90% fall. The payoff stops at a 100% loss there, while
 * the option book keeps losing, so the two part below that level. Null when it does not happen.
 */
export function totalLossFall(inputs: PricingInputs): number | null {
  const resolved = resolvePayoff(inputs);
  if (resolved.bookOnly) return null;
  if (resolved.legacy) {
    const { floorLevel } = deriveTerms(inputs);
    const decay = inputs.decay ?? NaN;
    const floorPerf = floorLevel - 1;
    const below = decay - (inputs.floorUnits ?? NaN);
    const at = (p: number) => (p >= floorPerf ? p * decay : floorPerf * decay + (p - floorPerf) * below);
    if (!(at(-0.9) < -1)) return null;
    const p = floorPerf * decay <= -1 ? -1 / decay : floorPerf + (-1 - floorPerf * decay) / below;
    return -p;
  }
  const { curve } = payoffModel(inputs, anyStart(inputs));
  if (!(curve.termReturn(0.1) < -1 - EPS)) return null;
  const level = totalLossLevel(curve);
  return Number.isFinite(level) ? 1 - level / 100 : null;
}

// ------------------------------------------------------------------ older Custom Option Book, while the Inputs page edits legs

/** The older Custom Option Book's leg bounds. The Option Positions section replaces them with MIN_POSITIONS and MAX_POSITIONS. */
export const MIN_LEGS = 1;
export const MAX_LEGS = 10;
export const MAX_LEG_QUANTITY = MAX_POSITION_QUANTITY;

/** The older inputs' Custom Option Book: empty Payoff Terms with every quantity typed. */
export function isCustomBook(inputs: Pick<PricingInputs, "bookMode">): boolean {
  return inputs.bookMode === "custom";
}
