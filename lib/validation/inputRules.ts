import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { MAX_LEVEL, MAX_PAYOFF_ROWS, MAX_POSITION_QUANTITY, MAX_POSITIONS } from "@/lib/engine/payoff";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { MAX_EXPIRIES, MAX_TENOR_DAYS, MIN_EXPIRIES, validateSchedule } from "@/lib/engine/schedule";
import { validateStructure } from "@/lib/engine/structure";
import type { PricingInputs } from "@/lib/engine/types";
import { NUMBER_LOCALE } from "@/lib/format";
import { blankInputs, underlyingName, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";

/**
 * Every input rule, shared by the field check on each edit and the full check behind Run Simulation.
 * The sections are the fill order of the Inputs page.
 */
export const INPUT_SECTIONS = [
  "Underlying And Market",
  "Product Terms",
  "Observation Expiries",
  "Option Positions",
  "Payoff Terms",
  "Rates",
  "Volatility",
  "Margin And Desk Terms",
] as const;

export type InputSection = (typeof INPUT_SECTIONS)[number];

export type FieldError = {
  /** Input key, such as spot, positions.2.percent or expiryDates.0. The field's test id is input-<key with dots as dashes>. */
  field: string;
  label: string;
  message: string;
  section: InputSection;
  /** Required: the field is empty. Invalid: it has a value that breaks a rule. */
  kind: "required" | "invalid";
  code?: string;
  fix?: string;
};

type NumberRule = {
  key: keyof DeskInputs;
  label: (u: string) => string;
  section: InputSection;
  min: number;
  max: number;
  /** Lower bound allowed itself, such as 0% costs. */
  minInclusive?: boolean;
  integer?: boolean;
  percent?: boolean;
  /** A whole multiple of this step, such as 100 points for the hedge strike. */
  step?: number;
  /** Optional: blank is allowed, and only a typed value is checked. */
  optional?: boolean;
  /** Read only under these margin rules; otherwise never required and never checked. */
  rules?: Array<DeskInputs["marginRule"]>;
};

const rules: NumberRule[] = [
  { key: "spot", label: (u) => `${u} Spot`, section: "Underlying And Market", min: 0, max: 1_000_000 },
  { key: "hedgeStrike", label: () => "Hedge Strike", section: "Underlying And Market", min: 0, max: 1_000_000, step: 100 },
  { key: "notionalCr", label: () => "Notional In Crore", section: "Product Terms", min: 0, max: 100_000 },
  // Any period up to 20 years.
  { key: "tenorDays", label: () => "Tenor In Days", section: "Product Terms", min: 1, max: MAX_TENOR_DAYS, minInclusive: true, integer: true },
  // Optional: a Spread whose participation is blank takes what is left of it, and a typed one is checked against the payoff.
  { key: "coupon", label: () => "Coupon", section: "Product Terms", min: -1, max: 10, minInclusive: true, percent: true, optional: true },
  { key: "startLevelUplift", label: () => "Start Level Uplift", section: "Product Terms", min: 0, max: 0.1, minInclusive: true, percent: true },
  { key: "startLevelRounding", label: () => "Start Level Rounding", section: "Product Terms", min: 1, max: 10_000, minInclusive: true, integer: true },
  { key: "startLevelOffset", label: () => "Start Level Offset", section: "Product Terms", min: -100_000, max: 100_000, minInclusive: true, integer: true },
  { key: "nbfcRate", label: () => "NBFC Rate", section: "Rates", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "premiumRate", label: () => "Premium Growth Rate", section: "Rates", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "marginGrowthRate", label: () => "Margin Growth Rate", section: "Rates", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "dailyVol", label: (u) => `${u} Daily Volatility`, section: "Volatility", min: 0, max: 0.1, percent: true },
  { key: "transactionCost", label: () => "Transaction Cost", section: "Margin And Desk Terms", min: 0, max: 0.2, minInclusive: true, percent: true },
  { key: "issuanceCost", label: () => "Issuance Cost", section: "Margin And Desk Terms", min: 0, max: 0.2, minInclusive: true, percent: true },
  { key: "marginCost", label: () => "Margin Cost", section: "Margin And Desk Terms", min: 0, max: 0.2, minInclusive: true, percent: true },
  { key: "exchangeForwardRate", label: () => "Exchange Forward Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "exchangeDiscountRate", label: () => "Exchange Discount Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "stressedForwardRate", label: () => "Stressed Forward Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "stressedDiscountRate", label: () => "Stressed Discount Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "stressSigmas", label: () => "Shock Sigmas", section: "Margin And Desk Terms", min: 0, max: 20 },
  { key: "stressDays", label: () => "Shock Days", section: "Margin And Desk Terms", min: 1, max: 30, minInclusive: true, integer: true },
  { key: "stressVolMultiplier", label: () => "Volatility Multiplier", section: "Margin And Desk Terms", min: 0, max: 10 },
  { key: "exposureMargin", label: () => "Exposure Margin", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "futuresMargin", label: () => "Futures Margin", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true },
  { key: "marginRate", label: () => "Margin Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true, rules: ["deltaNotional", "fixedShare"] },
  { key: "marginFundingRate", label: () => "Funding Rate", section: "Margin And Desk Terms", min: 0, max: 1, minInclusive: true, percent: true, rules: ["asCost"] },
  { key: "marginOutstandingRatio", label: () => "Outstanding Ratio", section: "Margin And Desk Terms", min: 0, max: 10, minInclusive: true, rules: ["asCost"] },
];

/** Levels run above 0% to 500% of start, a Slope from 0%. */
const LEVEL_RULE = { min: 0, max: MAX_LEVEL } as const;
/** A Spread's participation, a Slope's slope and a Step's size: any sign, a give-back being negative. */
const RATE_RULE = { min: -100, max: 100, minInclusive: true } as const;
const QUANTITY_RULE = { min: 0, max: MAX_POSITION_QUANTITY } as const;
const BAND_RULE = { min: 0, max: MAX_LEVEL } as const;
/** The payoff anchor's return: from a 100% loss to 1,000%. */
const ANCHOR_RULE = { min: -1, max: 10, minInclusive: true, percent: true } as const;

export type NumberFieldRule = {
  field: string;
  label: string;
  section: InputSection;
  min: number;
  max: number;
  minInclusive: boolean;
  integer: boolean;
  /** Typed as a % on screen and stored as a decimal. */
  percent: boolean;
  step?: number;
};

const rowName = (i: number) => `Row ${i + 1}`;
const positionName = (i: number) => `Position ${i + 1}`;

/**
 * The number fields of a payoff row: [field, label, rule], in the row's order, named as the row's cells name them: From, To and
 * Participation or Slope; At, Width and Jump. Participation, Slope and Jump are typed as % of the index's move, so their ranges
 * read in %; the stored multiples are the engine's.
 */
function rowFields(row: DeskRow, i: number): Array<[string, string, { min: number; max: number; minInclusive?: boolean; percent?: boolean }]> {
  const f = (k: string) => `payoffRows.${i}.${k}`;
  const rate = { ...RATE_RULE, percent: true };
  if (row.kind === "spread") {
    const out: Array<[string, string, { min: number; max: number; minInclusive?: boolean; percent?: boolean }]> = [
      [f("lower"), `${rowName(i)} From %`, LEVEL_RULE],
      [f("upper"), `${rowName(i)} To %`, LEVEL_RULE],
    ];
    if (row.participation !== null) out.push([f("participation"), `${rowName(i)} Participation %`, rate]);
    return out;
  }
  if (row.kind === "slope") {
    const out: Array<[string, string, { min: number; max: number; minInclusive?: boolean; percent?: boolean }]> = [[f("lower"), `${rowName(i)} From %`, { ...LEVEL_RULE, minInclusive: true }]];
    if (row.upper !== null) out.push([f("upper"), `${rowName(i)} To %`, LEVEL_RULE]);
    out.push([f("slope"), `${rowName(i)} Slope %`, rate]);
    return out;
  }
  return [
    [f("level"), `${rowName(i)} At %`, LEVEL_RULE],
    [f("band"), `${rowName(i)} Width %`, BAND_RULE],
    [f("size"), `${rowName(i)} Jump %`, rate],
  ];
}

/** Every number field and its range for the inputs in hand: the fixed fields, then each payoff row's and each position's. */
export function numberFieldRules(inputs: DeskInputs): NumberFieldRule[] {
  const u = underlyingName(inputs);
  const out: NumberFieldRule[] = rules.map((r) => ({
    field: String(r.key),
    label: r.label(u),
    section: r.section,
    min: r.min,
    max: r.max,
    minInclusive: Boolean(r.minInclusive),
    integer: Boolean(r.integer),
    percent: Boolean(r.percent),
    step: r.step,
  }));
  inputs.payoffRows.forEach((row, i) => {
    for (const [field, label, rule] of rowFields(row, i)) {
      out.push({ field, label, section: "Payoff Terms", min: rule.min, max: rule.max, minInclusive: Boolean(rule.minInclusive), integer: false, percent: Boolean(rule.percent) });
    }
  });
  out.push({ field: "payoffAnchor.value", label: inputs.payoffAnchor.kind === "plateau" ? "Return On The Top Plateau" : "Return At Start Level", section: "Payoff Terms", ...ANCHOR_RULE, integer: false });
  inputs.positions.forEach((p, i) => {
    out.push({ field: `positions.${i}.percent`, label: `${positionName(i)} Strike %`, section: "Option Positions", ...LEVEL_RULE, minInclusive: false, integer: false, percent: false });
    if (p.quantity !== null) out.push({ field: `positions.${i}.quantity`, label: `${positionName(i)} Quantity`, section: "Option Positions", ...QUANTITY_RULE, minInclusive: false, integer: false, percent: false });
  });
  return out;
}

/**
 * Every field Run Simulation requires for a product with this many expiries, payoff rows and positions: the fields that are
 * empty in Blank Inputs, plus the expiry, row and position fields the counts create.
 */
export function requiredFields(expiryCount: number, rows: DeskRow["kind"][] = [], positions = 0): FieldError[] {
  const blankRow = (kind: DeskRow["kind"]): DeskRow =>
    kind === "spread" ? { kind, lower: NaN, upper: NaN, participation: NaN } : kind === "slope" ? { kind, lower: NaN, upper: NaN, slope: NaN } : { kind, level: NaN, band: NaN, size: NaN };
  const sized: DeskInputs = {
    ...blankInputs(),
    expiryCount,
    expiryDates: Array.from({ length: expiryCount }, () => ""),
    payoffRows: rows.map(blankRow),
    positions: Array.from({ length: positions }, () => ({ percent: NaN, type: "", side: "", quantity: null })),
  };
  const fields = new Map<string, FieldError>();
  for (const e of [...validateDeskInputs(blankInputs(), { today: "9999-12-31" }), ...validateDeskInputs(sized, { today: "9999-12-31" })]) {
    if (e.kind === "required" && !fields.has(e.field)) fields.set(e.field, e);
  }
  return [...fields.values()];
}

const show = (v: number, percent?: boolean) => (percent ? `${(+(v * 100).toFixed(3)).toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: 3 })}%` : v.toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: 3 }));

/** The allowed range of a number field, as the popup states it. */
export function allowedRange(rule: Pick<NumberFieldRule, "min" | "max" | "minInclusive" | "percent" | "integer" | "step">): string {
  const from = `${rule.minInclusive ? "From" : "Above"} ${show(rule.min, rule.percent)} To ${show(rule.max, rule.percent)}`;
  if (rule.step) return `${from}, In Steps Of ${show(rule.step)}`;
  return rule.integer ? `${from}, Whole Numbers Only` : from;
}

/**
 * The range a field's help states, from the very rule it is checked with: a fixed field by its key, or a payoff row's, a
 * position's or the anchor's number by its kind. Quantity is in units, so it carries no % sign here.
 */
export function helpRange(field: keyof DeskInputs | "annualVol" | "rate" | "quantity" | "anchor"): string {
  const flags = { minInclusive: false, percent: false, integer: false };
  const daily = rules.find((r) => r.key === "dailyVol")!;
  const kinds = {
    // Annual is Daily times the square root of 365, so its range is the Daily one scaled the same way.
    annualVol: { ...daily, min: annualVolFromDaily(daily.min), max: annualVolFromDaily(daily.max) },
    // Participation, Slope and Jump share one rule, typed as % of the index's move.
    rate: { ...RATE_RULE, percent: true },
    quantity: QUANTITY_RULE,
    anchor: ANCHOR_RULE,
  } as const;
  const rule = field in kinds ? kinds[field as keyof typeof kinds] : rules.find((r) => r.key === field);
  if (!rule) throw new Error(`No rule for ${String(field)}`);
  return allowedRange({ ...flags, ...rule });
}

function checkNumber(
  value: number,
  rule: { min: number; max: number; minInclusive?: boolean; integer?: boolean; percent?: boolean; step?: number },
  label: string,
): { kind: "required" | "invalid"; message: string } | null {
  if (typeof value !== "number" || Number.isNaN(value)) return { kind: "required", message: `${label} is required.` };
  if (!Number.isFinite(value)) return { kind: "invalid", message: `${label} must be a finite number.` };
  if (rule.integer && !Number.isInteger(value)) return { kind: "invalid", message: `${label} must be a whole number.` };
  const low = rule.minInclusive ? value < rule.min : value <= rule.min;
  if (low || value > rule.max) {
    return {
      kind: "invalid",
      message: `${label} must be ${rule.minInclusive ? "at least" : "above"} ${show(rule.min, rule.percent)} and at most ${show(rule.max, rule.percent)}.`,
    };
  }
  if (rule.step && Math.abs(value / rule.step - Math.round(value / rule.step)) > 1e-9) {
    return { kind: "invalid", message: `${label} must be a multiple of ${show(rule.step)}.` };
  }
  return null;
}

/**
 * The check on one edited field, before it is kept: null keeps the value, a message reverts the field.
 * An empty field is kept, so a value can be cleared and typed again; Run Simulation reports it as missing.
 */
export function checkFieldEdit(inputs: DeskInputs, field: string, value: number | string): { label: string; message: string; range?: string } | null {
  if (typeof value === "number" && Number.isNaN(value)) return null;
  if (value === "") return null;
  const date = /^expiryDates\.(\d+)$/.exec(field);
  if (date) {
    const i = Number(date[1]);
    const label = `Expiry ${i + 1}`;
    const d = String(value);
    if (!isValidYmd(d)) return { label, message: `${label} is not a valid date.` };
    if (inputs.valuationDate && d <= inputs.valuationDate) return { label, message: `${label} must fall after the Valuation Date.`, range: `After ${formatDate(inputs.valuationDate)}` };
    const prev = inputs.expiryDates[i - 1];
    const next = inputs.expiryDates[i + 1];
    if (prev && isValidYmd(prev) && d <= prev) return { label, message: `${label} must fall after Expiry ${i}.`, range: `After ${prev}` };
    if (next && isValidYmd(next) && d >= next) return { label, message: `${label} must fall before Expiry ${i + 2}.`, range: `Before ${next}` };
    return null;
  }
  if (field === "annualVol") {
    // Annual is Daily times the square root of 365, so it takes the Daily range scaled the same way.
    const daily = numberFieldRules(inputs).find((x) => x.field === "dailyVol")!;
    const label = `${underlyingName(inputs)} Annual Volatility`;
    const scaled = { ...daily, label, min: annualVolFromDaily(daily.min), max: annualVolFromDaily(daily.max) };
    const r = checkNumber(Number(value), scaled, label);
    return r ? { label, message: r.message, range: allowedRange(scaled) } : null;
  }
  const rule = numberFieldRules(inputs).find((r) => r.field === field);
  if (!rule) return null;
  const r = checkNumber(Number(value), rule, rule.label);
  return r ? { label: rule.label, message: r.message, range: allowedRange(rule) } : null;
}

/** Errors shown only under their field: they open no popup and keep Run off until fixed. */
export const INLINE_ONLY_CODES = new Set([
  "coupon-exceeded",
  "strike-side",
  // A book typed one position at a time leaves kinks open on the way: each shows under the positions, and Run lists it.
  "payoff-leg-missing",
  "leg-duplicate",
  "leg-side",
  "payoff-unbounded",
  "row-participation-derived",
  "positions-empty-payoff-empty",
  "anchor",
]);

/** A payoff row's fields as its cells name them. */
const ROW_FIELD_NAMES: Record<string, string> = { lower: "From %", upper: "To %", level: "At %", band: "Width %", participation: "Participation %", slope: "Slope %", size: "Jump %" };

/** Engine issue fields mapped to input keys. */
function mapEngineField(field: string): { field: string; section: InputSection; label: string } {
  const position = /^positions\.(\d+)\.(\w+)$/.exec(field);
  if (position) {
    const names: Record<string, string> = { percent: "Strike %", type: "Put, Call Or Futures", side: "Buy Or Sell", quantity: "Quantity" };
    return { field, section: "Option Positions", label: `${positionName(Number(position[1]))} ${names[position[2]!] ?? position[2]}` };
  }
  const row = /^payoffRows\.(\d+)\.(\w+)$/.exec(field);
  if (row) return { field, section: "Payoff Terms", label: `${rowName(Number(row[1]))} ${ROW_FIELD_NAMES[row[2]!] ?? row[2]}` };
  const expiry = /^expiryDates\.(\d+)$/.exec(field);
  if (expiry) return { field, section: "Observation Expiries", label: `Expiry ${Number(expiry[1]) + 1}` };
  const map: Record<string, { section: InputSection; label: string; field?: string }> = {
    positions: { section: "Option Positions", label: "Option Positions", field: "positionCount" },
    positionCount: { section: "Option Positions", label: "Number Of Positions" },
    payoffRows: { section: "Payoff Terms", label: "Payoff Terms" },
    "payoffAnchor.value": { section: "Payoff Terms", label: "Payoff Anchor" },
    "payoffAnchor.kind": { section: "Payoff Terms", label: "Payoff Anchor", field: "payoffAnchor.value" },
    coupon: { section: "Product Terms", label: "Coupon" },
    tenorDays: { section: "Product Terms", label: "Tenor In Days" },
    startLevelOffset: { section: "Product Terms", label: "Start Level Offset" },
    marginRate: { section: "Margin And Desk Terms", label: "Margin Rate" },
    marginFundingRate: { section: "Margin And Desk Terms", label: "Funding Rate" },
    marginOutstandingRatio: { section: "Margin And Desk Terms", label: "Outstanding Ratio" },
    expiryCount: { section: "Observation Expiries", label: "Number Of Expiry Dates" },
    expiryDates: { section: "Observation Expiries", label: "Expiries" },
  };
  const m = map[field];
  return { field: m?.field ?? field, section: m?.section ?? "Product Terms", label: m?.label ?? field };
}

/**
 * Every field-level rule, in section order. Pure: the UI and the tests share it.
 * `today` is the India calendar date, so the valuation date cannot be in the future.
 */
export function validateDeskInputs(inputs: DeskInputs, opts: { today: string }): FieldError[] {
  const errors: FieldError[] = [];
  const u = underlyingName(inputs);
  const push = (e: FieldError) => {
    if (!errors.some((x) => x.field === e.field)) errors.push(e);
  };

  if (!inputs.underlying) push({ field: "underlying", label: "Underlying", section: "Underlying And Market", kind: "required", message: "Select Nifty or Sensex." });
  if (!inputs.valuationDate) {
    push({ field: "valuationDate", label: "Valuation Date", section: "Underlying And Market", kind: "required", message: "Valuation Date is required." });
  } else if (!isValidYmd(inputs.valuationDate)) {
    push({ field: "valuationDate", label: "Valuation Date", section: "Underlying And Market", kind: "invalid", message: "Valuation Date is not a valid date." });
  } else if (inputs.valuationDate > opts.today) {
    push({ field: "valuationDate", label: "Valuation Date", section: "Underlying And Market", kind: "invalid", message: "Valuation Date cannot be in the future.", fix: "Use today or an earlier date." });
  }

  for (const rule of rules) {
    if (rule.rules && !rule.rules.includes(inputs.marginRule)) continue;
    const value = inputs[rule.key] as number;
    if (rule.optional && Number.isNaN(value)) continue;
    const label = rule.label(u);
    const r = checkNumber(value, rule, label);
    if (r) push({ field: String(rule.key), label, section: rule.section, ...r });
  }

  // Day1 D62: the stressed spot, spot × (1 − sigmas × daily volatility × √days), must stay above zero.
  const stressMove = inputs.stressSigmas * inputs.dailyVol * Math.sqrt(inputs.stressDays);
  if (Number.isFinite(stressMove) && stressMove >= 1) {
    push({
      field: "stressSigmas",
      label: "Shock Sigmas",
      section: "Margin And Desk Terms",
      kind: "invalid",
      code: "stress-move",
      message: `The stress move of ${(stressMove * 100).toFixed(1)}% would take the stressed spot to zero or below.`,
      fix: "Lower the Shock Sigmas or the Shock Days, or check the Daily Volatility.",
    });
  }

  // Payoff Terms: each row's numbers; then the anchor, once there is a row to anchor.
  inputs.payoffRows.forEach((row, i) => {
    for (const [field, label, rule] of rowFields(row, i)) {
      const r = checkNumber((row as unknown as Record<string, number>)[field.split(".")[2]!]!, rule, label);
      if (r) push({ field, label, section: "Payoff Terms", ...r });
    }
  });
  if (inputs.payoffRows.length) {
    const label = inputs.payoffAnchor.kind === "plateau" ? "Return On The Top Plateau" : "Return At Start Level";
    const r = checkNumber(inputs.payoffAnchor.value, ANCHOR_RULE, label);
    if (r) push({ field: "payoffAnchor.value", label, section: "Payoff Terms", ...r });
  }

  // Option Positions: 1 to 20, each with a strike and a type, and a typed quantity where the Override is on.
  if (inputs.payoffRows.length > MAX_PAYOFF_ROWS) {
    push({ field: "payoffRows", label: "Payoff Terms", section: "Payoff Terms", kind: "invalid", message: `Use at most ${MAX_PAYOFF_ROWS} payoff rows.` });
  }
  if (!inputs.positions.length) {
    push({ field: "positionCount", label: "Option Positions", section: "Option Positions", kind: "required", message: "Add a position, or press Positions From Payoff." });
  } else if (inputs.positions.length > MAX_POSITIONS) {
    push({ field: "positionCount", label: "Option Positions", section: "Option Positions", kind: "invalid", message: `Use 1 to ${MAX_POSITIONS} positions.` });
  }
  inputs.positions.forEach((p, i) => {
    const name = positionName(i);
    const level = checkNumber(p.percent, LEVEL_RULE, `${name} Strike %`);
    if (level) push({ field: `positions.${i}.percent`, label: `${name} Strike %`, section: "Option Positions", ...level });
    if (!p.type) push({ field: `positions.${i}.type`, label: `${name} Put, Call Or Futures`, section: "Option Positions", kind: "required", message: "Select Put, Call or Futures." });
    if (p.quantity !== null) {
      const q = checkNumber(p.quantity, QUANTITY_RULE, `${name} Quantity`);
      if (q) push({ field: `positions.${i}.quantity`, label: `${name} Quantity`, section: "Option Positions", ...q });
    }
  });

  // Observation expiries
  const count = inputs.expiryCount;
  const countOk = Number.isInteger(count) && count >= MIN_EXPIRIES && count <= MAX_EXPIRIES;
  if (!countOk) {
    push({
      field: "expiryCount",
      label: "Number Of Expiry Dates",
      section: "Observation Expiries",
      kind: Number.isNaN(count) ? "required" : "invalid",
      message: Number.isNaN(count) ? "Pick the number of expiry dates." : `Pick ${MIN_EXPIRIES} to ${MAX_EXPIRIES} expiry dates.`,
    });
  } else {
    for (let i = 0; i < count; i++) {
      const d = inputs.expiryDates[i] ?? "";
      const label = `Expiry ${i + 1}`;
      if (!d) push({ field: `expiryDates.${i}`, label, section: "Observation Expiries", kind: "required", message: `${label} is required.` });
      else if (!isValidYmd(d)) push({ field: `expiryDates.${i}`, label, section: "Observation Expiries", kind: "invalid", message: `${label} is not a valid date.` });
    }
  }

  // Rules across rows and positions, once every field they read is in.
  const filled = !errors.some((e) => (e.section === "Payoff Terms" || e.section === "Option Positions") && e.kind === "required") && Number.isFinite(inputs.spot) && Number.isFinite(inputs.startLevelUplift);
  if (filled && inputs.positions.length) {
    for (const issue of validateStructure(inputs as unknown as PricingInputs)) {
      const mapped = mapEngineField(issue.field);
      push({ ...mapped, kind: "invalid", message: issue.message, code: issue.code, fix: issue.fix });
    }
  }
  const scheduleFilled =
    inputs.underlying !== "" &&
    isValidYmd(inputs.valuationDate) &&
    countOk &&
    Number.isInteger(inputs.tenorDays) &&
    inputs.tenorDays > 0 &&
    inputs.expiryDates.slice(0, count).every((d) => isValidYmd(d));
  if (scheduleFilled) {
    for (const issue of validateSchedule(inputs as unknown as PricingInputs).errors) {
      const mapped = mapEngineField(issue.field);
      push({ ...mapped, kind: "invalid", message: issue.message, code: issue.code, fix: issue.fix });
    }
  }

  const order = (e: FieldError) => INPUT_SECTIONS.indexOf(e.section);
  return errors.sort((a, b) => order(a) - order(b));
}

/**
 * The fill order: Product Terms opens once the Underlying and Valuation Date are filled, Observation Expiries once Product Terms
 * is, Option Positions once every expiry is, Payoff Terms once each position listed is filled (none yet is fine: Positions From
 * Payoff fills them from the rows), and the last three once there is a position and every payoff row is filled. Only empty
 * fields hold a step: a rule across fields broken later never locks the step being typed in.
 */
export function unlockedSteps(errors: FieldError[]): number {
  const missing = errors.filter((e) => e.kind === "required");
  const clean = (section: InputSection) => !missing.some((e) => e.section === section);
  if (missing.some((e) => e.field === "underlying" || e.field === "valuationDate")) return 1;
  if (!clean("Product Terms")) return 2;
  if (!clean("Observation Expiries")) return 3;
  if (missing.some((e) => e.section === "Option Positions" && e.field !== "positionCount")) return 4;
  if (!clean("Payoff Terms") || !clean("Option Positions")) return 5;
  return INPUT_SECTIONS.length;
}

/** Errors grouped by section, in section order, for the validation dialog. */
export function groupBySection(errors: FieldError[]): Array<{ title: InputSection; items: FieldError[] }> {
  return INPUT_SECTIONS.map((title) => ({ title, items: errors.filter((e) => e.section === title) })).filter((g) => g.items.length);
}

/** The section, and so the numbered group, a field belongs to. */
export function fieldSection(field: string): InputSection {
  const key = field.split(".")[0]!;
  const rule = rules.find((r) => r.key === key);
  if (rule) return rule.section;
  if (/^(positions|positionCount)$/.test(key)) return "Option Positions";
  if (/^(payoffRows|payoffAnchor)$/.test(key)) return "Payoff Terms";
  if (/^(productName|startLevelDirection|startLevelOffsetBefore|roundRupeeStrikes)$/.test(key)) return "Product Terms";
  if (/^(marginRule|forwardGrowthRule|rateCapRule)$/.test(key)) return "Margin And Desk Terms";
  if (key.startsWith("expiry") || key === "hedgeExpiryIndex") return "Observation Expiries";
  if (key === "underlying" || key === "valuationDate") return "Underlying And Market";
  if (key === "dailyVol") return "Volatility";
  return mapEngineField(field).section;
}

/** The data-testid of the input that holds a field. */
export function fieldTestId(field: string): string {
  if (field === "positionCount") return "positions-add";
  return `input-${field.replace(/\./g, "-")}`;
}
