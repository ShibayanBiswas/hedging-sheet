import type { OptionPosition, PayoffAnchor, PayoffRow, PositionType, StrikeRole, StrikeSide, ValidationIssue } from "@/lib/engine/types";

/**
 * The payoff as rows and the option positions that replicate it.
 *
 * Every row adds a slope over a range of levels, as % of the start level, and the rows add up. A position's units are the
 * change in the payoff's slope across its strike, measured on the rupee strikes as the Pricer's row 47 does:
 * units = slope above − slope below. A Put and a Call change the slope by the same +1 per unit, so the rule holds for both.
 * docs/payoff-terms.md has the rule, the sharing between positions at one strike and the proof against the workbooks.
 */

export const MAX_POSITIONS = 100;
/** Payoff Terms take this many rows at most: any realistic payoff, as any number of spreads, slopes and steps. */
export const MAX_PAYOFF_ROWS = 100;
/** Levels run above 0 to 500% of the start level. */
export const MAX_LEVEL = 500;
/** An Override quantity runs above 0 to this, in units per start level of notional. */
export const MAX_POSITION_QUANTITY = 1000;
/** The G0 protection step's band: one point below the protection strike. */
export const DEFAULT_STEP_BAND = 1;
export const START_ANCHOR: PayoffAnchor = { kind: "start", value: 0 };

const EPS = 1e-9;
/** Two levels this close are one strike. */
const SAME_LEVEL = 1e-7;

/** A row with its participation resolved: a blank one took what was left of the Coupon. */
export type ResolvedRow =
  | { kind: "spread"; lower: number; upper: number; participation: number; derived: boolean }
  | { kind: "slope"; lower: number; upper: number | null; slope: number }
  | { kind: "step"; level: number; band: number; size: number };

/** Where a row starts and ends, % of start; a Slope with no Upper runs to infinity. */
export function rowRange(row: PayoffRow | ResolvedRow): [number, number] {
  if (row.kind === "spread") return [row.lower, row.upper];
  if (row.kind === "slope") return [row.lower, row.upper ?? Infinity];
  return [row.level - row.band, row.level];
}

/** The amount a Spread pays over its range: Participation × (Upper − Lower) ÷ 100, written as Summary L10 is. */
export function spreadAmount(row: { lower: number; upper: number; participation: number }): number {
  return (row.upper / 100 - 1 - (row.lower / 100 - 1)) * row.participation;
}

export type PayoffCurve = {
  start: number;
  /** Rupee strike of a level, rounded to whole points unless the rupee strikes are not rounded. */
  rupee: (percent: number) => number;
  rows: ResolvedRow[];
  anchor: PayoffAnchor;
  /** Every row boundary, ascending, 0 first. */
  breaks: number[];
  /** The book's slope on (breaks[i], breaks[i + 1]), the last one above every row: Spread and Step rows over the rupee width. */
  slopes: number[];
  /** The term sheet's slope on the same ranges: a Spread's participation, a Slope's slope, a Step as a drop at its level. */
  termSlopes: number[];
  /** Slope above every row. */
  sigmaInf: number;
  /** Levels where the slope changes, ascending: each needs a Put or Call. */
  kinks: number[];
  /** Change of slope across a level: slope above − slope below. Zero away from every row boundary. */
  deltaAt: (percent: number) => number;
  /** 1 + the client return at a level s (a fraction of start), piecewise linear on the rupee strikes: what the book pays. */
  bookValue: (s: number) => number;
  /** The client return at s from the term sheet: spreads over their % width and each Step a drop just below its level. */
  termReturn: (s: number) => number;
};

function sortedUnique(xs: number[]): number[] {
  const out: number[] = [];
  for (const x of [...xs].sort((a, b) => a - b)) if (!out.length || Math.abs(x - out[out.length - 1]!) > SAME_LEVEL) out.push(x);
  return out;
}

function rupeeOf(start: number, round: boolean): (percent: number) => number {
  // Pricer row 27 = ROUND($B$6 × B25%, 0); workbook 5's row 32 = $B$6 × B30%, unrounded.
  return round ? (percent) => Math.round((start * percent) / 100) : (percent) => (start * percent) / 100;
}

/** The book's slope a row adds on its range. */
function bookSlope(row: ResolvedRow, start: number, rupee: (p: number) => number): number {
  if (row.kind === "slope") return row.slope;
  const [lo, hi] = rowRange(row);
  const width = rupee(hi) - rupee(lo);
  // Pricer row 47: payout × start ÷ (K_sell − K_buy); Pricer Z47: protection × decay × start ÷ (Z19 − AH19).
  if (row.kind === "spread") return (spreadAmount(row) * start) / width;
  return (row.size * start) / width;
}

/** The term sheet's slope on a row's range: a Step is a drop at its level, so it adds none. */
function termSlope(row: ResolvedRow): number {
  if (row.kind === "spread") return row.participation;
  if (row.kind === "slope") return row.slope;
  return 0;
}

function activeOn(row: ResolvedRow, lo: number, hi: number): boolean {
  const [a, b] = rowRange(row);
  return a <= lo + SAME_LEVEL && hi <= b + SAME_LEVEL;
}

/**
 * Builds the slopes of a set of rows. Participations must be resolved first.
 */
function buildCurve(rows: ResolvedRow[], anchor: PayoffAnchor, start: number, round: boolean): PayoffCurve {
  const rupee = rupeeOf(start, round);
  const breaks = sortedUnique([0, ...rows.flatMap((r) => rowRange(r).filter((x) => Number.isFinite(x)))]);
  const slopes: number[] = [];
  const termSlopes: number[] = [];
  for (let i = 0; i < breaks.length; i++) {
    const lo = breaks[i]!;
    const hi = breaks[i + 1] ?? Infinity;
    let book = 0;
    let term = 0;
    for (const row of rows) {
      if (!activeOn(row, lo, hi)) continue;
      book += bookSlope(row, start, rupee);
      term += termSlope(row);
    }
    slopes.push(book);
    termSlopes.push(term);
  }
  const sigmaInf = slopes[slopes.length - 1] ?? 0;
  const indexOf = (percent: number) => breaks.findIndex((b) => Math.abs(b - percent) <= SAME_LEVEL);
  const deltaAt = (percent: number) => {
    const i = indexOf(percent);
    if (i <= 0) return 0;
    return slopes[i]! - slopes[i - 1]!;
  };
  const kinks = breaks.filter((b, i) => i > 0 && Math.abs(slopes[i]! - slopes[i - 1]!) > EPS);

  // The book view: the slope of each range applies between the rupee strikes of its ends.
  const at = breaks.map((b) => rupee(b) / start);
  const integralBook = (a: number, b: number): number => {
    // ∫ from a to b of the book slope, a and b fractions of start.
    const sign = b >= a ? 1 : -1;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    let total = 0;
    for (let i = 0; i < breaks.length; i++) {
      const x0 = at[i]!;
      const x1 = i + 1 < at.length ? at[i + 1]! : Infinity;
      const overlap = Math.min(hi, x1) - Math.max(lo, x0);
      if (overlap > 0) total += slopes[i]! * overlap;
    }
    return sign * total;
  };
  const integralTerm = (a: number, b: number): number => {
    const sign = b >= a ? 1 : -1;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    let total = 0;
    for (let i = 0; i < breaks.length; i++) {
      const x0 = breaks[i]! / 100;
      const x1 = i + 1 < breaks.length ? breaks[i + 1]! / 100 : Infinity;
      const overlap = Math.min(hi, x1) - Math.max(lo, x0);
      if (overlap > 0) total += termSlopes[i]! * overlap;
    }
    // Each Step drops by its size just below its level: H(s ≥ level) − H(1 ≥ level).
    let jumps = 0;
    for (const row of rows) {
      if (row.kind !== "step") continue;
      const level = row.level / 100;
      const above = (x: number) => (x >= level - 1e-12 ? 1 : 0);
      jumps += row.size * (above(hi) - above(lo));
    }
    return sign * (total + jumps);
  };
  const top = breaks[breaks.length - 1]!;
  const bookAtStart = anchor.kind === "start" ? 1 + anchor.value : 1 + anchor.value - integralBook(1, rupee(top) / start);
  const termAtStart = anchor.kind === "start" ? anchor.value : anchor.value - integralTerm(1, top / 100);
  return {
    start,
    rupee,
    rows,
    anchor,
    breaks,
    slopes,
    termSlopes,
    sigmaInf,
    kinks,
    deltaAt,
    bookValue: (s) => bookAtStart + integralBook(1, s),
    termReturn: (s) => termAtStart + integralTerm(1, s),
  };
}

/**
 * The rows with each blank Spread participation resolved by Summary L10's rule, generalised: the participation that makes the
 * term sheet's return at the top of that spread equal the Coupon. For G0 that is the Coupon less the lower spreads' pay, over
 * the top spread's width. NaN when the Coupon is blank or cannot fix it.
 */
function resolveRows(rows: PayoffRow[], anchor: PayoffAnchor, coupon: number, start: number, round: boolean): ResolvedRow[] {
  const typed = rows.map((r): ResolvedRow => (r.kind === "spread" ? { ...r, participation: r.participation ?? 0, derived: r.participation == null } : r));
  const blank = typed.findIndex((r) => r.kind === "spread" && r.derived);
  if (blank < 0) return typed;
  const row = typed[blank] as Extract<ResolvedRow, { kind: "spread" }>;
  const with_ = (p: number) => typed.map((r, i) => (i === blank ? { ...row, participation: p } : r));
  const reach = (p: number) => buildCurve(with_(p), anchor, start, round).termReturn(row.upper / 100);
  const r0 = reach(0);
  const r1 = reach(1);
  const p = Number.isFinite(coupon) && Math.abs(r1 - r0) > EPS ? (coupon - r0) / (r1 - r0) : NaN;
  // Every other blank participation stays NaN: at most one Spread may take its participation from the Coupon.
  return with_(p).map((r, i) => (r.kind === "spread" && r.derived && i !== blank ? { ...r, participation: NaN } : r));
}

export function compilePayoff(rows: PayoffRow[], anchor: PayoffAnchor, coupon: number, start: number, round: boolean): PayoffCurve {
  return buildCurve(resolveRows(rows, anchor, coupon, start, round), anchor, start, round);
}

/** A position's units and how it prices. */
export type PositionUnits = {
  units: number[];
  /** Calls carrying the short futures leg that makes them the put. */
  parityFutures: boolean;
  /** B: futures left over after the positions, which must be 0. */
  residualFutures: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};

const sideSign = (side: StrikeSide | "") => (side === "S" ? -1 : 1);
const levelKey = (percent: number) => Math.round(percent / SAME_LEVEL);
const typeName = (t: PositionType) => (t === "C" ? "Call" : t === "F" ? "Futures" : "Put");
const plural = (t: PositionType) => (t === "F" ? "Futures Positions" : `${typeName(t)}s`);
export const fmtLevel = (x: number) => `${+x.toFixed(4)}%`;
const fmtUnits = (x: number) => `${+Math.abs(x).toFixed(4)}`;

/**
 * Units per position, §9 of the payoff rule:
 * 1. at each strike the change of slope Δ(k) is shared by the positions there: typed quantities first, the rest to the one
 *    automatic position; a Put and a Call at one strike split it so no futures are left, the Call taking the top slope less every
 *    other Call;
 * 2. Futures positions take the top slope the Calls leave;
 * 3. what is left, B, must be 0. When Calls sit where the payoff wants Puts, every Call carries its parity futures leg, so it
 *    replicates the Put, and B is the top slope alone. The older strike fields always priced a call strike that way.
 * With no payoff rows the positions are the payoff: every quantity is typed and every Call is a real call.
 */
export function positionUnits(curve: PayoffCurve, positions: OptionPosition[], bookOnly: boolean, alwaysParity = false): PositionUnits {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const units = positions.map(() => 0);
  const typedUnits = (p: OptionPosition, i: number, derived: number): number => {
    if (p.side === "" && !(Math.abs(derived) > EPS)) {
      errors.push({
        field: `positions.${i}.side`,
        code: "leg-side",
        message: `Position ${i + 1} Has A Typed Quantity But No Buy Or Sell, And The Payoff Gives It None`,
        fix: `Pick Buy or Sell for Position ${i + 1}.`,
      });
    }
    const sign = p.side === "" ? Math.sign(derived) || 1 : sideSign(p.side);
    return sign * (p.quantity ?? 0);
  };

  // 1. Options, strike by strike.
  const groups = new Map<number, number[]>();
  positions.forEach((p, i) => {
    if (p.type === "F") return;
    const key = levelKey(p.percent);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const mixed: Array<{ level: number; put: number; call: number; rest: number }> = [];
  for (const members of groups.values()) {
    const level = positions[members[0]!]!.percent;
    const delta = bookOnly ? 0 : curve.deltaAt(level);
    let rest = delta;
    for (const i of members) {
      const p = positions[i]!;
      if (p.quantity == null) continue;
      units[i] = typedUnits(p, i, delta);
      rest -= units[i]!;
    }
    const autos = members.filter((i) => positions[i]!.quantity == null);
    const puts = autos.filter((i) => positions[i]!.type === "P");
    const calls = autos.filter((i) => positions[i]!.type === "C");
    for (const same of [puts, calls]) {
      if (same.length > 1) {
        const t = positions[same[0]!]!.type;
        errors.push({
          field: `positions.${same[1]!}.percent`,
          code: "leg-duplicate",
          message: `Two ${plural(t)} At ${fmtLevel(level)} Share One Strike`,
          fix: `Merge The Two ${plural(t)} At ${fmtLevel(level)}.`,
        });
      }
    }
    if (puts.length && calls.length) mixed.push({ level, put: puts[0]!, call: calls[0]!, rest });
    else if (autos.length) units[autos[0]!] = rest;
  }
  // 2. Futures: the typed ones first.
  const futures = positions.map((p, i) => (p.type === "F" ? i : -1)).filter((i) => i >= 0);
  let futuresTyped = 0;
  futures.forEach((i) => {
    if (positions[i]!.quantity == null) return;
    units[i] = typedUnits(positions[i]!, i, curve.sigmaInf);
    futuresTyped += units[i]!;
  });

  // A Put and a Call at one strike: the Call takes the top slope less every other Call and the typed futures, the Put the rest,
  // so no futures are left. Highest strike first; a second such pair has nothing left for its Call.
  mixed.sort((a, b) => b.level - a.level);
  const callUnits = (skip: number) => positions.reduce((acc, p, i) => (p.type === "C" && i !== skip ? acc + units[i]! : acc), 0);
  for (const m of mixed) {
    const call = bookOnly ? 0 : curve.sigmaInf - futuresTyped - callUnits(m.call);
    units[m.call] = call;
    units[m.put] = m.rest - call;
  }

  // Then one automatic Futures position takes what the Calls leave of the top slope.
  const autoFutures = futures.filter((i) => positions[i]!.quantity == null);
  if (autoFutures.length > 1) {
    errors.push({ field: `positions.${autoFutures[1]!}.type`, code: "leg-duplicate", message: "Two Futures Positions Take The Same Top Slope", fix: "Merge The Two Futures Positions." });
  }
  const sumType = (t: PositionType) => positions.reduce((acc, p, i) => (p.type === t ? acc + units[i]! : acc), 0);
  if (autoFutures.length) units[autoFutures[0]!] = bookOnly ? 0 : curve.sigmaInf - sumType("C") - sumType("F");

  // 3. What is left must be 0.
  let parityFutures = false;
  let residual = bookOnly ? 0 : curve.sigmaInf - sumType("C") - sumType("F");
  const scale = Math.max(1, Math.abs(curve.sigmaInf));
  // The older inputs always gave a call strike its futures leg, whatever the other strikes.
  const anyCall = positions.some((p, i) => p.type === "C" && Math.abs(units[i]!) > EPS);
  if (anyCall && (alwaysParity || Math.abs(residual) > EPS * scale)) {
    parityFutures = true;
    residual = curve.sigmaInf - sumType("F");
  }
  if (Math.abs(residual) > EPS * scale) {
    const top = curve.kinks[curve.kinks.length - 1] ?? 100;
    errors.push({
      field: "positions",
      code: "payoff-unbounded",
      message: `The Payoff ${residual > 0 ? "Rises" : "Falls"} Without Limit Above ${fmtLevel(top)}: Add A Call At ${fmtLevel(top)} Or A Futures Position`,
      fix: `Add a Call at ${fmtLevel(top)} or a Futures position, its quantity automatic, so the book follows the top slope of ${fmtUnits(curve.sigmaInf)}.`,
    });
  }

  // A position away from every kink holds nothing; with no payoff rows, a position needs its quantity typed.
  positions.forEach((p, i) => {
    if (p.type === "F" || p.quantity != null) return;
    if (!(Math.abs(units[i]!) > EPS) && (bookOnly || !(Math.abs(curve.deltaAt(p.percent)) > EPS))) {
      warnings.push({ field: `positions.${i}.percent`, code: "leg-zero", message: `Position At ${fmtLevel(p.percent)} Has No Quantity`, fix: "Remove it, or type its quantity." });
    }
  });
  if (!bookOnly) {
    // Every kink needs a position.
    const at = new Set(positions.filter((p) => p.type !== "F").map((p) => levelKey(p.percent)));
    for (const k of curve.kinks) {
      if (at.has(levelKey(k))) continue;
      const need = curve.deltaAt(k);
      errors.push({
        field: "positions",
        code: "payoff-leg-missing",
        message: `The Payoff Bends At ${fmtLevel(k)} But No Position Sits There: Add A Put At ${fmtLevel(k)} To ${need < 0 ? "Sell" : "Buy"} ${fmtUnits(need)} Units`,
        fix: `Add a Put at ${fmtLevel(k)}, or press Positions From Payoff.`,
      });
    }
  }
  return { units, parityFutures, residualFutures: residual, errors, warnings };
}

/** Units at expiry of one position at level s: a parity call pays as the put it replicates. */
export function positionPayoff(type: PositionType, parity: boolean, k: number, s: number): number {
  if (type === "F") return s - k;
  if (type === "C" && !parity) return Math.max(s - k, 0);
  return Math.max(k - s, 0);
}

/** The rows a strike bounds, as roles: a Step's top and foot, a spread level, the end of a falling or rising slope. */
export function rolesAt(rows: ResolvedRow[], percent: number): StrikeRole[] {
  const on = (x: number) => Math.abs(x - percent) <= SAME_LEVEL;
  const roles = new Set<StrikeRole>();
  for (const row of rows) {
    if (row.kind === "step") {
      if (on(row.level)) roles.add("protection");
      if (on(row.level - row.band)) roles.add("outflow");
    } else if (row.kind === "spread") {
      if (on(row.lower) || on(row.upper)) roles.add("spread");
    } else if ((row.lower > 0 && on(row.lower)) || (row.upper != null && on(row.upper))) {
      roles.add(row.slope < 0 ? "floor" : "slope");
    }
  }
  // One role per strike, in the G0 order of precedence: a strike at the top of a step is the protection strike.
  for (const role of ["spread", "protection", "outflow", "floor", "slope"] as const) if (roles.has(role)) return [role];
  return ["leg"];
}

/**
 * The positions a payoff needs, one per kink: a Put at each, its quantity automatic, plus a Futures position at 100% when the
 * payoff keeps rising or falling above every row. A convenience to start from, not a template.
 */
export function positionsFromPayoff(curve: PayoffCurve): OptionPosition[] {
  const out: OptionPosition[] = [...curve.kinks].reverse().map((percent) => ({ percent, type: "P", side: "", quantity: null }));
  if (Math.abs(curve.sigmaInf) > EPS) out.push({ percent: 100, type: "F", side: "", quantity: null });
  return out;
}
