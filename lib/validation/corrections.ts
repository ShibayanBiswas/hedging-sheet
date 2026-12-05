import { lastWeekdayOfMonth } from "@/lib/dates";
import { addDays, daysBetween, formatDate, isValidYmd, parseYmd } from "@/lib/engine/dates";
import { autoHedgeStrike, DEFAULT_TERMS, defaultInputs } from "@/lib/engine/defaults";
import { compilePayoff, MAX_LEVEL, spreadAmount } from "@/lib/engine/payoff";
import { EXPIRY_WEEKDAY, maturityDate, snapExpiry, WEEKDAY_NAMES } from "@/lib/engine/schedule";
import { percentFromLevel, rupeeStrike, validateStructure } from "@/lib/engine/structure";
import type { PricingInputs, StrikeSide } from "@/lib/engine/types";
import { annualVolFromDaily, dailyVolFromAnnual } from "@/lib/engine/volatility";
import { fmtNumber, fmtPercent } from "@/lib/format";
import { DEFAULT_RULES, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";
import { draftStart, draftUnits, rowFilled } from "@/lib/inputs/positions";
import { numberFieldRules, validateDeskInputs, type FieldError, type NumberFieldRule } from "@/lib/validation/inputRules";

/**
 * Auto-correction of a value that breaks a rule. A committed value (on leaving the field or Enter) that breaks a rule becomes
 * the nearest valid value, or the Default Values value where nothing is nearer, and the field says so in a note. Only the field
 * being committed changes. Run Simulation corrects whatever is left the same way, on the field each rule names, so a
 * correctable value never blocks a run; an empty field in Blank Inputs and text that is no number or date still do.
 * docs/MANUAL.md, Corrections, lists the rules with what they correct to.
 */

export type Correction<T> = { value: T; note: string };

export type CorrectionContext = {
  /** The India calendar date: a Valuation Date never passes it. */
  today: string;
  /** The underlying's last close, the Spot's default; absent until the close has arrived. */
  spot?: number | null;
};

const EPS = 1e-9;
/** A level moved past its pair lands one percentage point inside it. */
const LEVEL_STEP = 1;

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;
const shownLevel = (x: number) => `${fmtNumber(x, 3)}%`;

/** Digits each number field shows, so a note reads the value as the field does. */
const DIGITS: Record<string, number> = { spot: 2, hedgeStrike: 0, notionalCr: 2, stressSigmas: 0, stressVolMultiplier: 2, startLevelOffset: 0, startLevelRounding: 0, marginOutstandingRatio: 4 };

function shown(rule: Pick<NumberFieldRule, "field" | "percent" | "integer">, x: number): string {
  if (rule.percent) return fmtPercent(x, 3);
  if (rule.integer) return fmtNumber(x, 0);
  if (/^positions\.\d+\.percent$/.test(rule.field) || /^payoffRows\.\d+\.(lower|upper|level)$/.test(rule.field)) return shownLevel(x);
  // A Step's Width is in % points of the Start Level.
  if (/^payoffRows\.\d+\.band$/.test(rule.field)) return `${fmtNumber(x, 2)}%`;
  if (/^positions\.\d+\.quantity$/.test(rule.field)) return fmtNumber(x, 2);
  return fmtNumber(x, DIGITS[rule.field] ?? 2);
}

const note = (what: string, value: string) => `${what}, ${value}`;

/** Spot, Hedge Strike, a strike and the like cannot be zero or below; rates, costs and slopes may be. */
const positiveOnly = (rule: NumberFieldRule) => !rule.minInclusive || rule.min >= 1;

function defaultFor(inputs: DeskInputs, field: string, ctx: CorrectionContext): number | null {
  if (field === "spot") return ctx.spot != null && ctx.spot > 0 ? ctx.spot : null;
  if (field === "hedgeStrike") return inputs.underlying && Number.isFinite(inputs.spot) && inputs.spot > 0 ? autoHedgeStrike(inputs.spot, inputs.underlying) : null;
  if (field === "dailyVol") return defaultInputs().dailyVol;
  if (/^positions\.\d+\.percent$/.test(field)) return 100;
  if (/^positions\.\d+\.quantity$/.test(field)) return 1;
  if (/^payoffRows\.\d+\.band$/.test(field)) return 1;
  if (/^payoffRows\.\d+\.(lower|upper|level)$/.test(field)) return 100;
  const rule = (DEFAULT_RULES as Record<string, unknown>)[field];
  if (typeof rule === "number") return rule;
  const v = (DEFAULT_TERMS as Record<string, unknown>)[field];
  return typeof v === "number" ? v : null;
}

function currentNumber(inputs: DeskInputs, field: string): number {
  const position = /^positions\.(\d+)\.(percent|quantity)$/.exec(field);
  if (position) return inputs.positions[Number(position[1])]?.[position[2] as "percent" | "quantity"] ?? NaN;
  const row = /^payoffRows\.(\d+)\.(\w+)$/.exec(field);
  if (row) {
    const v = (inputs.payoffRows[Number(row[1])] as unknown as Record<string, number | null> | undefined)?.[row[2]!];
    return typeof v === "number" ? v : NaN;
  }
  if (field === "payoffAnchor.value") return inputs.payoffAnchor.value;
  const v = inputs[field as keyof DeskInputs];
  return typeof v === "number" ? v : NaN;
}

const ruleFor = (inputs: DeskInputs, field: string) => numberFieldRules(inputs).find((r) => r.field === field);

/**
 * A number against its own range: a sign typo on a field that cannot be negative is made positive, a decimal in a whole
 * number field is rounded, the Hedge Strike goes to the nearest 100, a value above the maximum is lowered to it, a rate below its
 * minimum is raised to it, and zero where zero is not allowed takes the Default Values value. Null when the value is fine.
 */
function fitRange(inputs: DeskInputs, rule: NumberFieldRule, v: number, ctx: CorrectionContext): Correction<number> | null {
  let x = v;
  let what: string | null = null;
  if (x < 0 && positiveOnly(rule)) {
    x = -x;
    what = "Made Positive";
  }
  if (rule.integer && !Number.isInteger(x)) {
    x = Math.round(x);
    what = "Rounded To A Whole Number";
  }
  if (rule.step && Math.abs(x / rule.step - Math.round(x / rule.step)) > EPS) {
    x = Math.round(x / rule.step) * rule.step;
    what = `Rounded To The Nearest ${fmtNumber(rule.step, 0)}`;
  }
  if (x > rule.max) {
    x = rule.max;
    what = "Lowered To The Maximum";
  }
  const low = rule.minInclusive ? x < rule.min : x <= rule.min;
  if (low) {
    if (!positiveOnly(rule)) {
      x = rule.min;
      what = "Raised To The Minimum";
    } else {
      const fallback = defaultFor(inputs, rule.field, ctx);
      if (fallback == null) {
        // Nothing to fall back on, such as a Spot of 0 before the close has arrived: the field keeps what it had.
        const current = currentNumber(inputs, rule.field);
        return { value: current, note: Number.isFinite(current) ? note("Kept, It Must Be Above Zero", shown(rule, current)) : "Kept Empty, It Must Be Above Zero" };
      }
      x = fallback;
      what = rule.field === "spot" ? "Set To The Last Close" : rule.field === "hedgeStrike" ? "Set To The Auto Hedge Strike" : "Set To The Default";
    }
  }
  return what ? { value: x, note: note(what, shown(rule, x)) } : null;
}

const withRow = (inputs: DeskInputs, i: number, patch: Record<string, number | null>): DeskInputs => ({
  ...inputs,
  payoffRows: inputs.payoffRows.map((r, j) => (j === i ? ({ ...r, ...patch } as DeskRow) : r)),
});

/**
 * A row's level against its pair: a Spread's or Slope's Upper must sit above its Lower, so one moved past the other lands one
 * point inside it; a Step's band must end above 0%. Then each row must be a whole rupee point wide at the start level.
 */
function correctRowLevel(inputs: DeskInputs, i: number, key: string, x: number): Correction<number> | null {
  const row = inputs.payoffRows[i];
  if (!row) return null;
  if (row.kind === "spread" || row.kind === "slope") {
    const lower = key === "lower" ? x : row.lower;
    const upper = key === "upper" ? x : row.upper;
    if (upper === null || !Number.isFinite(lower) || !Number.isFinite(upper) || upper > lower + EPS) {
      return correctRupeeWidth(inputs, i, key, x);
    }
    if (key === "upper") {
      const y = Math.min(MAX_LEVEL, lower + LEVEL_STEP);
      return y > lower ? { value: y, note: note("Raised Above Lower", shownLevel(y)) } : null;
    }
    const y = Math.max(row.kind === "slope" ? 0 : upper / 2, upper - LEVEL_STEP);
    return { value: round4(y), note: note("Lowered Below Upper", shownLevel(round4(y))) };
  }
  if (key === "band") {
    if (Number.isFinite(row.level) && !(row.level - x > 0)) {
      const y = row.level > LEVEL_STEP ? row.level - LEVEL_STEP : round4(row.level / 2);
      return { value: y, note: note("Lowered Below The Level", `${fmtNumber(y, 2)}%`) };
    }
    return correctRupeeWidth(inputs, i, key, x);
  }
  if (key === "level" && Number.isFinite(row.band) && !(x - row.band > 0)) {
    const y = round4(row.band + LEVEL_STEP);
    return { value: y, note: note("Raised Above The Width", shownLevel(y)) };
  }
  return correctRupeeWidth(inputs, i, key, x);
}

/** A Spread or Step under one rupee point wide at this start level widens to one point: its Upper, or its Band, moves out. */
function correctRupeeWidth(inputs: DeskInputs, i: number, key: string, x: number): Correction<number> | null {
  const row = inputs.payoffRows[i];
  const start = draftStart(inputs);
  if (!row || row.kind === "slope" || !Number.isFinite(start)) return null;
  const round = inputs.roundRupeeStrikes;
  const k = (p: number) => rupeeStrike(start, p, round);
  if (row.kind === "spread") {
    const lower = key === "lower" ? x : row.lower;
    const upper = key === "upper" ? x : row.upper;
    if (!Number.isFinite(lower) || !Number.isFinite(upper) || k(upper) - k(lower) > 0 || key !== "upper") return null;
    const y = percentFromLevel(k(lower) + 1, start);
    return { value: y, note: note("Widened To One Point", shownLevel(y)) };
  }
  const level = key === "level" ? x : row.level;
  const band = key === "band" ? x : row.band;
  if (!Number.isFinite(level) || !Number.isFinite(band) || k(level) - k(level - band) > 0 || key !== "band") return null;
  const y = round4(level - percentFromLevel(k(level) - 1, start));
  return { value: y, note: note("Widened To One Point", fmtNumber(y, 4)) };
}

/** The payoff the rows give with the inputs in hand: null until every row is filled. */
function curveOf(inputs: DeskInputs, coupon: number) {
  if (!inputs.payoffRows.length || !inputs.payoffRows.every(rowFilled)) return null;
  const start = draftStart(inputs);
  const anchor = Number.isFinite(inputs.payoffAnchor.value) ? inputs.payoffAnchor : { ...inputs.payoffAnchor, value: 0 };
  return compilePayoff(inputs.payoffRows, anchor, coupon, Number.isFinite(start) ? start : 1e6, Number.isFinite(start) && inputs.roundRupeeStrikes);
}

/**
 * The Coupon. With a Spread taking its participation from it, the Coupon must leave that Spread a share: one at or below what the
 * other rows pay at its top is raised just above it. With every participation typed, a Coupon the payoff does not pay becomes what
 * it pays at the top of its upside spreads, or on its top plateau.
 */
function correctCoupon(inputs: DeskInputs, ranged: Correction<number> | null, v: number): Correction<number> | null {
  const x = ranged ? ranged.value : v;
  const curve = curveOf(inputs, x);
  if (!curve || !Number.isFinite(x)) return ranged;
  const derived = curve.rows.find((r) => r.kind === "spread" && r.derived);
  if (derived && derived.kind === "spread") {
    if (derived.participation > 0) return ranged;
    const others = curve.termReturn(derived.upper / 100) - spreadAmount(derived);
    if (!Number.isFinite(others)) return ranged;
    // The smallest Coupon above what the other rows pay, at the field's 0.001% steps.
    const least = (Math.floor(others * 1e5 + EPS) + 1) / 1e5;
    return least <= 10 ? { value: least, note: note("Raised Above What The Other Rows Pay", fmtPercent(least, 3)) } : ranged;
  }
  const errors = validateStructure({ ...(inputs as unknown as PricingInputs), coupon: x }).filter((e) => e.code === "coupon-exceeded" || e.code === "coupon-unreachable");
  if (!errors.length) return ranged;
  const reach = reachOf(inputs);
  return reach != null && reach >= -1 && reach <= 10 ? { value: reach, note: note("Set To What The Payoff Pays", fmtPercent(reach, 3)) } : ranged;
}

/** What the payoff pays that the Coupon is checked against, with every participation typed. */
function reachOf(inputs: DeskInputs): number | null {
  const curve = curveOf(inputs, NaN);
  if (!curve) return null;
  const up = curve.rows.filter((r) => r.kind === "spread" && (r.derived || r.participation > 0));
  if (up.length) return curve.termReturn(Math.max(...up.map((r) => (r.kind === "spread" ? r.upper : 0))) / 100);
  if (Math.abs(curve.sigmaInf) > EPS) return null;
  return curve.termReturn((curve.breaks[curve.breaks.length - 1] ?? 100) / 100 + 1);
}

const lastFilledExpiry = (inputs: DeskInputs): { index: number; date: string } | null => {
  const n = Number.isInteger(inputs.expiryCount) ? inputs.expiryCount : 0;
  for (let i = n - 1; i >= 0; i--) if (isValidYmd(inputs.expiryDates[i])) return { index: i, date: inputs.expiryDates[i]! };
  return null;
};

/** The correction of one committed number field, or null when the value is fine as typed. */
export function correctNumber(inputs: DeskInputs, field: string, v: number, ctx: CorrectionContext): Correction<number | null> | null {
  if (!Number.isFinite(v)) return null;
  if (field === "annualVol") {
    const c = correctNumber(inputs, "dailyVol", dailyVolFromAnnual(v), ctx);
    return c && c.value != null ? { value: annualVolFromDaily(c.value), note: c.note.replace(/[^,]+$/, ` ${fmtPercent(annualVolFromDaily(c.value), 3)}`) } : c;
  }
  const rule = ruleFor(inputs, field);
  if (!rule) return null;
  const ranged = fitRange(inputs, rule, v, ctx);
  const x = ranged ? ranged.value : v;
  if (!Number.isFinite(x)) return ranged;
  const row = /^payoffRows\.(\d+)\.(lower|upper|level|band)$/.exec(field);
  if (row) {
    const paired = correctRowLevel(withRow(inputs, Number(row[1]), { [row[2]!]: x }), Number(row[1]), row[2]!, x);
    return paired ?? ranged;
  }
  if (field === "coupon") return correctCoupon(inputs, ranged, v);
  if (field === "tenorDays" && isValidYmd(inputs.valuationDate)) {
    const last = lastFilledExpiry(inputs);
    const need = last ? daysBetween(inputs.valuationDate, last.date) : 0;
    if (last && x < need && need <= rule.max) return { value: need, note: note(`Raised To Reach Expiry ${last.index + 1}`, shown(rule, need)) };
  }
  return ranged;
}

/** A Valuation Date after today moves to today; one on or after Expiry 1 moves to the day before it. */
export function correctValuationDate(inputs: DeskInputs, ymd: string, ctx: CorrectionContext): Correction<string> | null {
  if (!isValidYmd(ymd)) return null;
  let d = ymd;
  let what: string | null = null;
  if (d > ctx.today) {
    d = ctx.today;
    what = "Moved To Today";
  }
  const count = Number.isInteger(inputs.expiryCount) ? inputs.expiryCount : 0;
  const first = inputs.expiryDates.slice(0, count).findIndex((e) => isValidYmd(e));
  if (first >= 0 && d >= inputs.expiryDates[first]!) {
    d = addDays(inputs.expiryDates[first]!, -1);
    what = `Moved Before Expiry ${first + 1}`;
  }
  return what ? { value: d, note: note(what, formatDate(d)) } : null;
}

/** The underlying's expiry in the month a date falls in, shifted by whole months. */
function expiryInMonth(ymd: string, months: number, weekday: number): string {
  const d = parseYmd(ymd);
  const m = d.getUTCMonth() + months;
  return lastWeekdayOfMonth(d.getUTCFullYear() + Math.floor(m / 12), (((m % 12) + 12) % 12) + 1, weekday);
}

/**
 * An expiry moves to its month's last expiry weekday, then into its place: after the Valuation Date and the expiry before
 * it, before the expiry after it and on or before the maturity. Past a neighbour it becomes the first expiry after it, or
 * the last before it; with no expiry month between its neighbours it keeps what it had. The note says what happened.
 */
export function correctExpiryDate(inputs: DeskInputs, i: number, typed: string): Correction<string> {
  const u = inputs.underlying;
  if (!u || !isValidYmd(typed)) return { value: typed, note: "" };
  const weekday = EXPIRY_WEEKDAY[u];
  let d = snapExpiry(typed, u);
  let what = d !== typed ? `Moved To The Last ${WEEKDAY_NAMES[weekday]}` : "";
  const prev = inputs.expiryDates[i - 1];
  const next = inputs.expiryDates[i + 1];
  const after = isValidYmd(prev) && (!isValidYmd(inputs.valuationDate) || prev > inputs.valuationDate)
    ? { date: prev, label: `Expiry ${i}` }
    : isValidYmd(inputs.valuationDate)
      ? { date: inputs.valuationDate, label: "The Valuation Date" }
      : null;
  const maturity = isValidYmd(inputs.valuationDate) && Number.isInteger(inputs.tenorDays) && inputs.tenorDays > 0 ? maturityDate(inputs) : null;
  const firstAfter = (b: string) => (expiryInMonth(b, 0, weekday) > b ? expiryInMonth(b, 0, weekday) : expiryInMonth(b, 1, weekday));
  const lastBefore = (b: string, inclusive: boolean) => {
    const same = expiryInMonth(b, 0, weekday);
    return same < b || (inclusive && same === b) ? same : expiryInMonth(b, -1, weekday);
  };
  if (after && d <= after.date) {
    d = firstAfter(after.date);
    what = `Moved After ${after.label}`;
  }
  if (isValidYmd(next) && d >= next) {
    d = lastBefore(next, false);
    what = `Moved Before Expiry ${i + 2}`;
  }
  if (maturity && d > maturity) {
    d = lastBefore(maturity, true);
    what = "Moved Before The Maturity";
  }
  if (after && d <= after.date) {
    const current = inputs.expiryDates[i] ?? "";
    const bound = isValidYmd(next) && next <= (maturity ?? next) ? `Expiry ${i + 2}` : "The Maturity";
    return { value: current, note: `Kept, No Expiry Month Between ${after.label} And ${bound}` };
  }
  return { value: d, note: what ? note(what, formatDate(d)) : "" };
}

/** A Buy Or Sell the payoff does not give, on a position whose quantity follows the payoff, becomes the side it needs. */
export function correctSide(inputs: DeskInputs, i: number, side: StrikeSide): Correction<StrikeSide> | null {
  const p = inputs.positions[i];
  if (!p || p.quantity !== null) return null;
  const units = draftUnits({ ...inputs, positions: inputs.positions.map((x, j) => (j === i ? { ...x, side: "" } : x)) });
  const u = units?.units[i];
  if (u == null || !(Math.abs(u) > EPS)) return null;
  const want: StrikeSide = u < 0 ? "S" : "B";
  if (want === side) return null;
  return { value: want, note: `Set To ${want === "B" ? "Buy" : "Sell"}, The Payoff Needs It` };
}

/** Rule codes Run Simulation corrects rather than refuses. */
export const CORRECTED_AT_RUN = new Set([
  "strike-positive",
  "quantity",
  "row-range",
  "rupee-width",
  "coupon-unreachable",
  "coupon-exceeded",
  "strike-side",
  "expiry-past",
  "expiry-order",
  "expiry-maturity",
]);

type Fixed = { inputs: DeskInputs; field: string; note: string };

function setNumber(inputs: DeskInputs, field: string, value: number | null): DeskInputs {
  const position = /^positions\.(\d+)\.(percent|quantity)$/.exec(field);
  if (position) return { ...inputs, positions: inputs.positions.map((p, j) => (j === Number(position[1]) ? { ...p, [position[2]!]: value } : p)) };
  const row = /^payoffRows\.(\d+)\.(\w+)$/.exec(field);
  if (row) return withRow(inputs, Number(row[1]), { [row[2]!]: value });
  if (field === "payoffAnchor.value") return { ...inputs, payoffAnchor: { ...inputs.payoffAnchor, value: value ?? NaN } };
  return { ...inputs, [field]: value };
}

const same = (a: unknown, b: unknown) => a === b || (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b));

/** The correction of the field a rule names, from its current value; null when that field has no correction to make. */
function fixError(inputs: DeskInputs, e: FieldError, ctx: CorrectionContext): Fixed | null {
  const field = e.field;
  if (field === "valuationDate") {
    const c = correctValuationDate(inputs, inputs.valuationDate, ctx);
    return c ? { inputs: { ...inputs, valuationDate: c.value }, field, note: c.note } : null;
  }
  const expiry = /^expiryDates\.(\d+)$/.exec(field);
  if (expiry) {
    const i = Number(expiry[1]);
    const c = correctExpiryDate(inputs, i, inputs.expiryDates[i] ?? "");
    return same(c.value, inputs.expiryDates[i]) ? null : { inputs: { ...inputs, expiryDates: Object.assign([...inputs.expiryDates], { [i]: c.value }) }, field, note: c.note };
  }
  const side = /^positions\.(\d+)\.side$/.exec(field);
  if (side) {
    const i = Number(side[1]);
    const current = inputs.positions[i]?.side;
    if (!current) return null;
    const c = correctSide(inputs, i, current);
    return c ? { inputs: { ...inputs, positions: inputs.positions.map((p, j) => (j === i ? { ...p, side: c.value } : p)) }, field, note: c.note } : null;
  }
  const current = currentNumber(inputs, field);
  if (!Number.isFinite(current)) return null;
  const c = correctNumber(inputs, field, current, ctx);
  if (!c || same(c.value, current)) return null;
  return { inputs: setNumber(inputs, field, c.value), field, note: c.note };
}

/**
 * What Run Simulation corrects before it checks the inputs: every rule broken across fields after the commits, such as a
 * Buy Or Sell the payoff no longer gives once the rows are in, is corrected on the field the rule names, one at a time
 * until none is left that can be. Empty fields and anything with no correction are left for the run's popup.
 */
export function correctForRun(inputs: DeskInputs, ctx: CorrectionContext): { inputs: DeskInputs; notes: Record<string, string> } {
  let current = inputs;
  const notes: Record<string, string> = {};
  for (let pass = 0; pass < 60; pass++) {
    const errors = validateDeskInputs(current, { today: ctx.today }).filter((e) => e.kind === "invalid");
    const fixed = errors.map((e) => fixError(current, e, ctx)).find((f) => f != null);
    if (!fixed) break;
    current = fixed.inputs;
    notes[fixed.field] = fixed.note;
  }
  return { inputs: current, notes };
}
