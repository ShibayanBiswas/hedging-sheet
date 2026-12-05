import { compilePayoff, DEFAULT_STEP_BAND, MAX_PAYOFF_ROWS, MAX_POSITIONS, positionsFromPayoff, positionUnits, type PayoffCurve, type PositionUnits } from "@/lib/engine/payoff";
import { buildStrikes, cashPart, curveFacts, payoffModel, startLevel } from "@/lib/engine/structure";
import type { OptionPosition, PayoffRow, PricingInputs } from "@/lib/engine/types";
import type { DeskInputs, DeskPosition, DeskRow, InputMode } from "@/lib/inputs/draft";

/**
 * Payoff Terms rows and Option Positions as the Inputs page edits them. The two lists are independent: any number of rows, and
 * 1 to 20 positions of any Put, Call or Futures, bought or sold, in any order. Nothing here is a template.
 */

export type RowKind = PayoffRow["kind"];

/** A new row: Default Values fills a neutral row in, Blank Inputs leaves it empty. */
export function newRow(kind: RowKind, mode: InputMode): DeskRow {
  const blank = mode === "blank";
  if (kind === "spread") return { kind, lower: blank ? NaN : 100, upper: blank ? NaN : 110, participation: blank ? NaN : 1 };
  if (kind === "slope") return { kind, lower: blank ? NaN : 0, upper: blank ? null : 85, slope: blank ? NaN : 1 };
  return { kind, level: blank ? NaN : 85, band: DEFAULT_STEP_BAND, size: blank ? NaN : 0.24 };
}

export function addRow(rows: DeskRow[], kind: RowKind, mode: InputMode): DeskRow[] {
  return rows.length >= MAX_PAYOFF_ROWS ? rows : [...rows, newRow(kind, mode)];
}

export function removeRow(rows: DeskRow[], i: number): DeskRow[] {
  return rows.filter((_, j) => j !== i);
}

export function setRow(rows: DeskRow[], i: number, patch: Partial<DeskRow>): DeskRow[] {
  return rows.map((r, j) => (j === i ? ({ ...r, ...patch } as DeskRow) : r));
}

/** Moves a row up one place; the order never changes the payoff, only how the rows read. */
export function moveRowUp(rows: DeskRow[], i: number): DeskRow[] {
  if (i <= 0 || i >= rows.length) return rows;
  const out = [...rows];
  [out[i - 1], out[i]] = [out[i]!, out[i - 1]!];
  return out;
}

/**
 * A row as another kind, keeping what it pays in the book where it can: a Spread and a Slope over the same range swap their
 * participation and slope; a Step becomes the Spread or Slope of its band at size ÷ band; a Spread or Slope becomes the Step at
 * its Upper with its range as the band and its pay as the size. A number the new kind cannot take from the old is left blank.
 */
export function setRowKind(rows: DeskRow[], i: number, kind: RowKind): DeskRow[] {
  const r = rows[i];
  if (!r || r.kind === kind) return rows;
  const lower = r.kind === "step" ? r.level - r.band : r.lower;
  const upper = r.kind === "step" ? r.level : r.upper;
  const rate = r.kind === "spread" ? r.participation : r.kind === "slope" ? r.slope : r.band > 0 ? r.size / (r.band / 100) : NaN;
  const finite = (x: number | null | undefined) => (x != null && Number.isFinite(x) ? x : NaN);
  let next: DeskRow;
  if (kind === "spread") next = { kind, lower: lower > 0 ? lower : NaN, upper: finite(upper), participation: rate == null ? NaN : finite(rate) };
  else if (kind === "slope") next = { kind, lower, upper: upper == null ? null : upper, slope: finite(rate) };
  else {
    const width = upper == null ? NaN : upper - lower;
    next = { kind, level: finite(upper), band: Number.isFinite(width) && width > 0 ? width : DEFAULT_STEP_BAND, size: rate == null ? NaN : finite((rate * width) / 100) };
  }
  return rows.map((x, j) => (j === i ? next : x));
}

/** A new position: a Put at 100% with its quantity from the payoff in Default Values; empty in Blank Inputs. */
export function newPosition(mode: InputMode): DeskPosition {
  return mode === "blank" ? { percent: NaN, type: "", side: "", quantity: null } : { percent: 100, type: "P", side: "", quantity: null };
}

export function addPosition(positions: DeskPosition[], mode: InputMode): DeskPosition[] {
  return positions.length >= MAX_POSITIONS ? positions : [...positions, newPosition(mode)];
}

export function removePosition(positions: DeskPosition[], i: number): DeskPosition[] {
  return positions.filter((_, j) => j !== i);
}

export function setPosition(positions: DeskPosition[], i: number, patch: Partial<DeskPosition>): DeskPosition[] {
  return positions.map((p, j) => (j === i ? { ...p, ...patch } : p));
}

/** Every number a row needs, typed. A blank Spread participation is null, so it does not count as missing. */
export function rowFilled(row: DeskRow): boolean {
  if (row.kind === "spread") return [row.lower, row.upper].every(Number.isFinite) && (row.participation === null || Number.isFinite(row.participation));
  if (row.kind === "slope") return Number.isFinite(row.lower) && Number.isFinite(row.slope) && (row.upper === null || Number.isFinite(row.upper));
  return [row.level, row.band, row.size].every(Number.isFinite);
}

/** The start level once the spot and the uplift are in; NaN before. */
export function draftStart(inputs: DeskInputs): number {
  return Number.isFinite(inputs.spot) && Number.isFinite(inputs.startLevelUplift) ? startLevel(inputs) : NaN;
}

/**
 * The payoff the rows give, once every row is filled: kinks, slopes and the term sheet's return. A blank Coupon leaves a derived
 * Spread at NaN. Before the spot is in, levels are read at a notional start so the rows still show their shape.
 */
export function draftCurve(inputs: DeskInputs): PayoffCurve | null {
  if (!inputs.payoffRows.every(rowFilled)) return null;
  const start = draftStart(inputs);
  const anchor = Number.isFinite(inputs.payoffAnchor.value) ? inputs.payoffAnchor : { ...inputs.payoffAnchor, value: 0 };
  return compilePayoff(inputs.payoffRows, anchor, inputs.coupon, Number.isFinite(start) ? start : 1e6, Number.isFinite(start) ? inputs.roundRupeeStrikes : false);
}

/**
 * What a row adds to the client's return across its range, read out from the Start Level: a row above 100% as the index rises
 * through it, a row at or below 100% as the index falls through it. A Spread pays its participation times its width, a Slope its
 * slope times its width, a Step its jump. NaN for a Slope with No Limit, or a row not yet filled.
 */
export function rowPays(row: PayoffRow): number {
  if (row.kind === "step") return Number.isFinite(row.level) ? (row.level <= 100 ? -row.size : row.size) : NaN;
  if (row.upper == null) return NaN;
  const amount = ((row.upper - row.lower) / 100) * (row.kind === "spread" ? (row.participation ?? NaN) : row.slope);
  return row.upper <= 100 ? -amount : amount;
}

/**
 * The Spread that Fill From Coupon gives the Coupon's rest to: the highest one whose participation is still blank, else the
 * highest that pays upward, as the Coupon is checked at the top of that one. -1 when there is none.
 */
export function couponRow(rows: DeskRow[]): number {
  const spreads = rows.flatMap((r, i) => (r.kind === "spread" ? [{ r, i }] : []));
  const top = (list: typeof spreads) => list.reduce((best, x) => (best < 0 || x.r.upper > (rows[best] as Extract<DeskRow, { kind: "spread" }>).upper ? x.i : best), -1);
  const blank = spreads.filter((x) => x.r.participation !== null && !Number.isFinite(x.r.participation));
  if (blank.length) return top(blank);
  return top(spreads.filter((x) => x.r.participation === null || x.r.participation > 0));
}

/** Each position's units as the table shows them, once every row and each position's strike and type are in. */
export function draftUnits(inputs: DeskInputs): PositionUnits | null {
  const curve = draftCurve(inputs);
  if (!curve) return null;
  if (!inputs.positions.every((p) => Number.isFinite(p.percent) && p.percent > 0 && p.type !== "")) return null;
  const positions = inputs.positions.map((p): OptionPosition => ({ ...p, type: p.type as OptionPosition["type"], quantity: p.quantity != null && Number.isFinite(p.quantity) ? p.quantity : p.quantity == null ? null : 0 }));
  return positionUnits(curve, positions, inputs.payoffRows.length === 0);
}

/** Positions From Payoff: one automatic Put per kink, and a Futures position when the payoff keeps rising. Null until every row is in. */
export function positionsFromDraft(inputs: DeskInputs): DeskPosition[] | null {
  const curve = draftCurve(inputs);
  if (!curve) return null;
  return positionsFromPayoff(curve).map((p) => ({ ...p }));
}

export type PayoffDigest = {
  /** What the Coupon is checked against: the return at the top of the upside spreads, or on the top plateau. */
  reach: number | null;
  /** A typed Coupon the payoff does not pay, with no Spread taking it. */
  mismatch: boolean;
  /** A − 1, once every position is in and the spot is known. */
  cash: number | null;
  max: number | null;
  min: number | null;
  protection: number | null;
  /** The steepest downside slope, the decay. */
  leverage: number | null;
  /** % of start. */
  lossLevel: number | null;
  /** B, once every position is in. */
  residual: number | null;
  /** Highest first: each kink's level and the units a position there needs. */
  kinks: Array<{ level: number; units: number }>;
};

const finiteOrNull = (x: number | null | undefined) => (x != null && Number.isFinite(x) ? x : null);

/** The read-only facts under Payoff Terms: the kinks with their units, the cash part, the range, protection and the 100% loss. */
export function payoffDigest(inputs: DeskInputs): PayoffDigest {
  const curve = draftCurve(inputs);
  const empty: PayoffDigest = { reach: null, mismatch: false, cash: null, max: null, min: null, protection: null, leverage: null, lossLevel: null, residual: null, kinks: [] };
  if (!curve || !inputs.payoffRows.length) return empty;
  const facts = curveFacts(curve);
  const derived = curve.rows.some((r) => r.kind === "spread" && r.derived);
  const reach = finiteOrNull(facts.couponReach);
  const digest: PayoffDigest = {
    ...empty,
    reach,
    mismatch: !derived && reach != null && Number.isFinite(inputs.coupon) && Math.abs(reach - inputs.coupon) > 1e-9,
    max: finiteOrNull(facts.maxReturn),
    min: finiteOrNull(facts.minReturn),
    protection: finiteOrNull(facts.protection),
    leverage: finiteOrNull(facts.leverage),
    lossLevel: finiteOrNull(facts.totalLossLevel),
    kinks: [...curve.kinks].reverse().map((level) => ({ level, units: curve.deltaAt(level) })),
  };
  const start = draftStart(inputs);
  if (!Number.isFinite(start) || !inputs.positions.length || !inputs.positions.every((p) => Number.isFinite(p.percent) && p.percent > 0 && p.type !== "" && (p.quantity === null || Number.isFinite(p.quantity)))) return digest;
  const priced = inputs as unknown as PricingInputs;
  const model = payoffModel(priced, start);
  if (model.units.errors.length) return digest;
  return { ...digest, cash: finiteOrNull(cashPart(priced, buildStrikes(priced, start), start)), residual: finiteOrNull(model.units.residualFutures) };
}
