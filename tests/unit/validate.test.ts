import { describe, expect, it } from "vitest";

import { bsPrice } from "@/lib/engine/black-scholes";
import { annualVolFromDaily, dailyVolFromAnnual } from "@/lib/engine/volatility";
import { EXPIRY_WEEKDAY, expiryForMonth, medianExpiryIndex } from "@/lib/engine/schedule";
import { bookReturn, clientReturn, payoffLevels } from "@/lib/engine/structure";
import type { HedgeInputs, Underlying } from "@/lib/engine/types";
import { blankInputs, toDraft, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";
import { fieldTestId, groupBySection, INPUT_SECTIONS, numberFieldRules, requiredFields, validateDeskInputs } from "@/lib/validation/inputRules";

import defaults from "../fixtures/default-inputs.json";
import invalid from "../fixtures/invalid-cases.json";
import { blankFillInputs, priceLikeTheApp } from "../helpers/mock-market";

const TODAY = "2026-10-28";
/** Default Values at the mock close, as the Inputs page edits it: G0's payoff rows and six automatic Puts. */
const base = toDraft(defaults.inputs as unknown as HedgeInputs);
const ROW_KINDS: Array<DeskRow["kind"]> = ["spread", "spread", "step", "slope", "slope"];
const rowsWith = (d: DeskInputs, i: number, patch: Record<string, number | null>) => d.payoffRows.map((r, j) => (j === i ? ({ ...r, ...patch } as DeskRow) : r));

/**
 * The invalid cases of the fixture whose fields the Inputs page still has, and the payoff and position cases of the new model.
 * The older strike, protection, floor and participation cases have no field to break any more.
 */
const fieldCases = invalid.cases.filter((c) => Object.keys(c.patch).every((k) => k in base));
const payoffCases: Array<{ name: string; patch: Partial<DeskInputs>; field: string; label: string; message: string }> = [
  { name: "a spread whose Upper is not above its Lower", patch: { payoffRows: rowsWith(base, 0, { upper: 120 }) }, field: "payoffRows.0.upper", label: "Row 1 Upper", message: "Must Be Above Lower" },
  { name: "a typed top participation that falls short of the Coupon", patch: { payoffRows: rowsWith(base, 1, { participation: 5 }) }, field: "coupon", label: "Coupon", message: "Cannot Be Reached" },
  { name: "a position at a strike of zero", patch: { positions: base.positions.map((p, i) => (i === 0 ? { ...p, percent: 0 } : p)) }, field: "positions.0.percent", label: "Position 1 Strike %", message: "above 0" },
  { name: "a side against the payoff", patch: { positions: base.positions.map((p, i) => (i === 1 ? { ...p, side: "S" as const } : p)) }, field: "positions.1.side", label: "Position 2 Buy Or Sell", message: "Must Be A Buy" },
  { name: "a kink with no position", patch: { positions: base.positions.filter((_, i) => i !== 4) }, field: "positionCount", label: "Option Positions", message: "Bends At 84%" },
];

describe("validateDeskInputs", () => {
  it("passes the Default Values inputs", () => {
    expect(validateDeskInputs(base, { today: TODAY })).toEqual([]);
  });

  it("flags every empty field of Blank Inputs as required, grouped by section in page order", () => {
    const errors = validateDeskInputs(blankInputs(), { today: TODAY });
    expect(errors.every((e) => e.kind === "required")).toBe(true);
    const fields = errors.map((e) => e.field);
    for (const key of ["underlying", "valuationDate", "spot", "nbfcRate", "tenorDays", "startLevelUplift", "expiryCount", "positionCount", "notionalCr", "transactionCost", "dailyVol", "stressSigmas", "stressDays", "stressVolMultiplier", "exposureMargin", "futuresMargin"]) {
      expect(fields).toContain(key);
    }
    // The Coupon is optional; no row or position fields until one is added.
    expect(fields).not.toContain("coupon");
    expect(fields.some((f) => /^payoffRows|^positions\./.test(f))).toBe(false);
    const order = errors.map((e) => INPUT_SECTIONS.indexOf(e.section));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(groupBySection(errors)[0]!.title).toBe("Underlying And Market");
  });

  it("asks for the expiry rows once the expiry count is picked", () => {
    const draft: DeskInputs = { ...blankInputs(), expiryCount: 3, expiryDates: ["", "", ""] };
    const fields = validateDeskInputs(draft, { today: TODAY }).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(["expiryDates.0", "expiryDates.1", "expiryDates.2"]));
    expect(fields).not.toContain("expiryCount");
  });

  for (const c of [...fieldCases, ...payoffCases]) {
    it(`catches ${c.name}`, () => {
      const errors = validateDeskInputs({ ...base, ...(c.patch as Partial<DeskInputs>) }, { today: TODAY });
      const hit = errors.find((e) => e.field === c.field);
      expect(hit, JSON.stringify(errors.map((e) => `${e.field}: ${e.message}`))).toBeDefined();
      expect(hit!.label).toBe(c.label);
      expect(hit!.message).toContain(c.message);
      expect(hit!.kind).toBe("invalid");
    });
  }

  it("rejects a number that is not finite and a date that is not a date", () => {
    const errors = validateDeskInputs({ ...base, spot: Infinity, valuationDate: "2026-13-45" }, { today: TODAY });
    expect(errors.find((e) => e.field === "spot")?.message).toContain("finite");
    expect(errors.find((e) => e.field === "valuationDate")?.message).toContain("not a valid date");
  });

  it("maps fields to their input test ids", () => {
    expect(fieldTestId("spot")).toBe("input-spot");
    expect(fieldTestId("positions.2.percent")).toBe("input-positions-2-percent");
    expect(fieldTestId("payoffRows.0.upper")).toBe("input-payoffRows-0-upper");
    expect(fieldTestId("payoffAnchor.value")).toBe("input-payoffAnchor-value");
    expect(fieldTestId("positionCount")).toBe("positions-add");
  });
});

describe("Blank Inputs suite, unit level", () => {
  const filled = blankFillInputs();
  const errorsFor = (patch: Partial<DeskInputs>) => validateDeskInputs({ ...filled, ...patch }, { today: TODAY });
  /** Fields Blank Inputs does not leave empty or only reads under a rule: the optional Coupon, the start level's rounding and offset, and the margin rule's rates. */
  const notRequired = new Set(["coupon", "startLevelRounding", "startLevelOffset", "marginRate", "marginFundingRate", "marginOutstandingRatio"]);

  it("B2.1 the required field list covers every field, expiry row, payoff row and position", () => {
    const fields = requiredFields(6, ROW_KINDS, 6).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(["underlying", "valuationDate", "expiryCount", "positions.0.type", "positions.5.percent", "payoffRows.0.participation", "payoffRows.2.size", "payoffAnchor.value"]));
    for (const r of numberFieldRules(filled)) if (!notRequired.has(r.field)) expect(fields, r.field).toContain(r.field);
    expect(new Set(fields).size).toBe(fields.length);
  });

  it("B2.1 clearing any one required field leaves exactly that field in the list", () => {
    const cleared = (field: string): Partial<DeskInputs> => {
      const row = /^payoffRows\.(\d+)\.(\w+)$/.exec(field);
      const position = /^positions\.(\d+)\.(\w+)$/.exec(field);
      if (row) return { payoffRows: rowsWith(filled, Number(row[1]), { [row[2]!]: NaN }) };
      if (position) return { positions: filled.positions.map((p, i) => (i === Number(position[1]) ? { ...p, [position[2]!]: position[2] === "type" ? "" : NaN } : p)) };
      if (field === "payoffAnchor.value") return { payoffAnchor: { ...filled.payoffAnchor, value: NaN } };
      if (field.startsWith("expiryDates.")) return { expiryDates: filled.expiryDates.map((d, i) => (i === Number(field.split(".")[1]) ? "" : d)) };
      return { [field]: field === "valuationDate" ? "" : NaN } as Partial<DeskInputs>;
    };
    for (const { field } of requiredFields(6, ROW_KINDS, 6)) {
      if (["underlying", "expiryCount", "positionCount"].includes(field)) continue;
      const errors = errorsFor(cleared(field));
      expect(errors.map((e) => e.field), field).toEqual([field]);
      expect(errors[0]!.kind).toBe("required");
    }
  });

  it("B3.8 an invalid date and a future valuation date are rejected", () => {
    for (const valuationDate of ["2026-02-30", "2026-13-01", "28-10-2026"]) {
      expect(errorsFor({ valuationDate }).find((e) => e.field === "valuationDate")?.message).toContain("not a valid date");
    }
    expect(errorsFor({ valuationDate: "2026-10-29" }).find((e) => e.field === "valuationDate")?.message).toContain("future");
    expect(errorsFor({ valuationDate: TODAY })).toEqual([]);
  });

  it("B4.1 a row whose Upper is not above its Lower names the row, for every Spread and Slope", () => {
    for (const i of [0, 1, 3, 4]) {
      const row = filled.payoffRows[i]!;
      // A Spread's Upper down to its Lower; a Slope from 0% takes its Lower up to its Upper instead, an Upper of 0% being out of range.
      const patch: Record<string, number | null> = row.kind === "spread" ? { upper: row.lower } : row.kind === "slope" ? { lower: row.upper } : {};
      const hit = errorsFor({ payoffRows: rowsWith(filled, i, patch) }).find((e) => e.field === `payoffRows.${i}.upper`);
      expect(hit?.message, `row ${i + 1}`).toBe(`Row ${i + 1} Upper Must Be Above Lower`);
      expect(hit?.code).toBe("row-range");
    }
  });

  it("B4.2 two automatic Puts at one strike are a duplicate to merge", () => {
    const hit = errorsFor({ positions: [...filled.positions, { percent: 137, type: "P", side: "", quantity: null }] }).find((e) => e.code === "leg-duplicate");
    expect(hit?.message).toBe("Two Puts At 137% Share One Strike");
    expect(hit?.fix).toBe("Merge The Two Puts At 137%.");
  });

  it("B4.3 a position's strike of zero or below is rejected", () => {
    for (const v of [0, -10]) {
      expect(errorsFor({ positions: filled.positions.map((p, i) => (i === 5 ? { ...p, percent: v } : p)) }).find((e) => e.field === "positions.5.percent")?.kind).toBe("invalid");
    }
  });

  it("B5.2 expiries that do not rise or repeat are rejected", () => {
    const base = filled.expiryDates;
    for (const third of [base[1]!, "2030-01-31"]) {
      const dates = [...base];
      dates[2] = third;
      expect(errorsFor({ expiryDates: dates }).find((e) => e.field === "expiryDates.2")?.code).toBe("expiry-order");
    }
  });

  it("B5.5 the option expiry is the median, the lower middle one for an even count", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(medianExpiryIndex)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  describe("B6.1 expiry weekday rule", () => {
    /** Independent of the engine: walk back from the month's last day to the weekday. */
    const expected = (valuation: string, month: number, weekday: number) => {
      const raw = new Date(`${valuation}T00:00:00Z`);
      // Summary G4 = G2 + G3 with G3 = months × 30.5: Excel's day is the whole part.
      raw.setUTCDate(raw.getUTCDate() + Math.floor(month * 30.5));
      const d = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth() + 1, 0));
      while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() - 1);
      return d.toISOString().slice(0, 10);
    };
    const months = [1, 3, 6, 12, 24, 36, 48, 60];
    const valuations = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
    for (const u of ["Sensex", "Nifty"] as Underlying[]) {
      it(`${u} expires on the last ${u === "Sensex" ? "Thursday" : "Tuesday"} of the month for months ${months.join(", ")}`, () => {
        for (const v of valuations) {
          for (const m of months) expect(expiryForMonth(v, m, u), `${u} ${v} month ${m}`).toBe(expected(v, m, EXPIRY_WEEKDAY[u]));
        }
      });
    }
    it("hand-checked: 28-Oct-2026 month 1 is raw 28-Nov-2026, so the last Thursday and Tuesday of November", () => {
      expect(expiryForMonth("2026-10-28", 1, "Sensex")).toBe("2026-11-26");
      expect(expiryForMonth("2026-10-28", 1, "Nifty")).toBe("2026-11-24");
    });
  });

  it("B7.4 and B7.5 every kink needs a position, named with the units it needs; a position at no kink holds nothing", () => {
    const missing = errorsFor({ positions: filled.positions.filter((p) => p.percent !== 85) }).find((e) => e.code === "payoff-leg-missing");
    expect(missing?.message).toBe("The Payoff Bends At 85% But No Position Sits There: Add A Put At 85% To Sell 25.6 Units");
    const r = priceLikeTheApp({ ...filled, positions: [...filled.positions, { percent: 100, type: "P", side: "", quantity: null }] });
    expect(r.warnings.map((w) => w.message)).toContain("Position At 100% Has No Quantity");
    expect(r.structure.strikes.at(-1)!.units).toBe(0);
  });

  it("B7.6 a participation out of range is rejected; a negative one is a give-back", () => {
    expect(errorsFor({ payoffRows: rowsWith(filled, 0, { participation: 150 }) }).find((e) => e.field === "payoffRows.0.participation")?.kind).toBe("invalid");
    const giveBack: DeskRow = { kind: "spread", lower: 135, upper: 140, participation: -6 };
    const calls = [140, 135].map((percent) => ({ percent, type: "C" as const, side: "" as const, quantity: null }));
    expect(errorsFor({ payoffRows: [...filled.payoffRows, giveBack], positions: [...filled.positions, ...calls] })).toEqual([]);
  });

  it("B8.2 put-call parity holds on a single leg", () => {
    const args = { spot: 76835.78, strike: 70000, days: 1500, growth: 0.055, discount: 0.065, vol: 0.18 };
    const call = bsPrice({ ...args, type: "C" });
    const put = bsPrice({ ...args, type: "P" });
    const fwd = args.spot * Math.exp((args.growth * args.days) / 365);
    const df = Math.exp((-args.discount * args.days) / 365);
    expect(call - put).toBeCloseTo((fwd - args.strike) * df, 6);
  });

  it("B9.1 an unreachable coupon is reported on the Coupon with a suggestion", () => {
    // A typed top participation that falls short, and a lower spread that alone pays more than the coupon.
    for (const rows of [rowsWith(filled, 1, { participation: 2 }), rowsWith(filled, 0, { participation: 60 })]) {
      const hit = errorsFor({ payoffRows: rows }).find((e) => e.code === "coupon-unreachable");
      expect(hit?.field, JSON.stringify(rows.slice(0, 2))).toBe("coupon");
      expect(hit?.fix).toBeTruthy();
    }
  });

  it("B9.2 a coupon at the reachable boundary converges with a residual below 1e-9", () => {
    const coupon = 0.02 + 1e-4;
    // So little is left for the top spread that the 127% Put must now be sold: its side follows the payoff.
    const r = priceLikeTheApp({ ...filled, coupon });
    expect(r.structure.strikes[1]!.side).toBe("S");
    expect(errorsFor({ coupon })).toEqual([]);
    expect(r.diagnostics.goalSeekResidual).toBeLessThan(1e-9);
  });

  it("B10.1 to B10.5 the step's band, the floor slope and the start uplift rules", () => {
    expect(errorsFor({ payoffRows: rowsWith(filled, 2, { band: 90 }) }).map((e) => e.code)).toContain("row-range");
    expect(errorsFor({ payoffRows: rowsWith(filled, 2, { band: 0 }) }).find((e) => e.field === "payoffRows.2.band")?.kind).toBe("invalid");
    // A floor slope moved down keeps a valid product once its position moves with it.
    expect(errorsFor({ payoffRows: rowsWith(filled, 4, { upper: 65 }), positions: filled.positions.map((p) => (p.percent === 70 ? { ...p, percent: 65 } : p)) })).toEqual([]);
    expect(errorsFor({ startLevelUplift: 0 })).toEqual([]);
    expect(errorsFor({ startLevelUplift: -0.01 }).find((e) => e.field === "startLevelUplift")?.kind).toBe("invalid");
  });

  it("B11.1 and B11.2 annual volatility is daily times the square root of 365, both ways", () => {
    for (const daily of [0.005, 0.008737487838572993, 0.02]) {
      expect(Math.abs(annualVolFromDaily(daily) - daily * Math.sqrt(365))).toBeLessThan(1e-12);
      expect(Math.abs(dailyVolFromAnnual(annualVolFromDaily(daily)) - daily)).toBeLessThan(1e-12);
    }
  });

  it("B15.1 payoff levels: every kink and position, the step and 0.01% below it, zero and every 5% between, sorted", () => {
    const r = priceLikeTheApp(filled);
    const levels = payoffLevels(r.inputs, r.structure.strikes);
    const has = (x: number) => levels.some((l) => Math.abs(l - x) < 1e-9);
    for (const s of r.structure.strikes) expect(has(s.percent / 100 - 1), `strike ${s.percent}`).toBe(true);
    expect(has(-0.15)).toBe(true);
    expect(has(-0.15 - 0.0001)).toBe(true);
    expect(has(0)).toBe(true);
    for (let x = -0.5; x <= 0.37 + 1e-9; x += 0.05) expect(has(Math.round(x * 1e6) / 1e6), `step ${x}`).toBe(true);
    expect([...levels].sort((a, b) => b - a)).toEqual(levels);
  });

  it("B15.4 the payoff at every kink equals the option book payoff", () => {
    const r = priceLikeTheApp(filled);
    for (const k of r.structure.strikes) {
      const p = k.strike / r.structure.startLevel - 1;
      // The book spreads the protection drop over the 84% to 85% band, where the term sheet drops at once.
      if (p > -0.16 - 1e-9 && p < -0.15) continue;
      expect(Math.abs(bookReturn(r.inputs, r.structure.strikes, r.structure.startLevel, p) - clientReturn(r.inputs, p)), `kink ${k.percent}`).toBeLessThan(1e-9);
    }
  });

  it("B16.1 and B16.2 the stress grids have 15 rows from −50% to +20% and their rows sum", () => {
    const r = priceLikeTheApp(filled);
    const moves = Array.from({ length: 15 }, (_, i) => Math.round((-0.5 + 0.05 * i) * 100) / 100);
    expect(r.markToMarket.rows.map((m) => Math.round(m.move * 100) / 100)).toEqual(moves);
    expect(r.dayOneVegaHedge.margin.map((m) => Math.round(m.move * 100) / 100)).toEqual(moves);
    for (const m of r.markToMarket.rows) expect(Math.abs(m.futuresMarginCr + m.markToMarketCr + m.optionsMarginCr - m.totalRequirementCr)).toBeLessThan(1e-9);
    for (const m of r.dayOneVegaHedge.margin) expect(Math.abs(m.initialMarginCr + m.exposureMarginCr - m.totalMarginCr)).toBeLessThan(1e-9);
  });
});
