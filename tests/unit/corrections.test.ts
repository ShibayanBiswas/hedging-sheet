import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { daysBetween } from "@/lib/engine/dates";
import { autoHedgeStrike } from "@/lib/engine/defaults";
import { blankInputs, defaultDraft, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";
import {
  correctExpiryDate,
  correctForRun,
  correctNumber,
  correctSide,
  correctValuationDate,
  CORRECTED_AT_RUN,
  type CorrectionContext,
} from "@/lib/validation/corrections";
import { numberFieldRules, validateDeskInputs } from "@/lib/validation/inputRules";

const TODAY = "2026-10-28";
const ctx: CorrectionContext = { today: TODAY, spot: 76835.78 };
/** Default Values at the e2e close: G0's rows (Spread 125→127 at 1, 127→137 from the Coupon, the 85% step, the decay, the floor) and six automatic Puts. */
const base = (): DeskInputs => defaultDraft({ valuationDate: TODAY, spot: 76835.78 });
const fix = (field: string, v: number, inputs = base(), c = ctx) => correctNumber(inputs, field, v, c);
const withRows = (patch: (rows: DeskRow[]) => DeskRow[]): DeskInputs => ({ ...base(), payoffRows: patch(base().payoffRows) });

describe("a number against its own range", () => {
  it("makes a sign typo positive where only positive makes sense, and clamps a rate to its range", () => {
    expect(fix("spot", -76835.78)).toEqual({ value: 76835.78, note: "Made Positive, 76,835.78" });
    expect(fix("nbfcRate", -0.05)).toEqual({ value: 0, note: "Raised To The Minimum, 0.000%" });
    expect(fix("nbfcRate", 1.5)).toEqual({ value: 1, note: "Lowered To The Maximum, 100.000%" });
    expect(fix("startLevelUplift", 0.25)).toEqual({ value: 0.1, note: "Lowered To The Maximum, 10.000%" });
    expect(fix("coupon", 11)).toEqual({ value: 10, note: "Lowered To The Maximum, 1,000.000%" });
  });

  it("rounds a whole number field and the Hedge Strike to its 100s", () => {
    expect(fix("tenorDays", 1940.4)).toEqual({ value: 1940, note: "Rounded To A Whole Number, 1,940" });
    expect(fix("stressDays", 2.6)).toEqual({ value: 3, note: "Rounded To A Whole Number, 3" });
    expect(fix("hedgeStrike", 77350)).toEqual({ value: 77400, note: "Rounded To The Nearest 100, 77,400" });
    expect(fix("hedgeStrike", 77320)).toEqual({ value: 77300, note: "Rounded To The Nearest 100, 77,300" });
  });

  it("takes the Default Values value for zero where zero is not allowed", () => {
    expect(fix("tenorDays", 0)).toEqual({ value: 1940, note: "Set To The Default, 1,940" });
    expect(fix("stressDays", 0.4)).toEqual({ value: 2, note: "Set To The Default, 2" });
    expect(fix("dailyVol", 0)).toEqual({ value: 0.009, note: "Set To The Default, 0.900%" });
    expect(fix("startLevelRounding", 0)).toEqual({ value: 100, note: "Set To The Default, 100" });
    expect(fix("spot", 0)).toEqual({ value: 76835.78, note: "Set To The Last Close, 76,835.78" });
    expect(fix("hedgeStrike", 0)).toEqual({ value: autoHedgeStrike(76835.78, "Sensex"), note: "Set To The Auto Hedge Strike, 77,300" });
  });

  it("keeps what the field had when there is nothing to fall back on", () => {
    expect(fix("spot", 0, base(), { today: TODAY })).toEqual({ value: 76835.78, note: "Kept, It Must Be Above Zero, 76,835.78" });
    expect(fix("spot", 0, blankInputs(), { today: TODAY })).toEqual({ value: NaN, note: "Kept Empty, It Must Be Above Zero" });
  });

  it("leaves a value that is fine alone", () => {
    for (const [field, v] of [["spot", 74151.04], ["coupon", 1.1], ["nbfcRate", 0], ["tenorDays", 1940], ["hedgeStrike", 77300], ["startLevelOffset", 100]] as const) expect(fix(field, v)).toBeNull();
  });

  it("holds a margin rule's rate to its range", () => {
    expect(fix("marginRate", 2, { ...base(), marginRule: "deltaNotional" })).toEqual({ value: 1, note: "Lowered To The Maximum, 100.000%" });
  });

  it("whatever is typed in any number field, the corrected value passes every rule on that field", () => {
    const inputs = base();
    for (const rule of numberFieldRules(inputs).filter((r) => !/\./.test(r.field))) {
      fc.assert(
        fc.property(fc.double({ min: -2 * rule.max - 1, max: 2 * rule.max + 1, noNaN: true }), (v) => {
          const c = fix(rule.field, v, inputs);
          const next = { ...inputs, [rule.field]: c ? c.value : v };
          const left = validateDeskInputs(next, { today: TODAY }).filter((e) => e.field === rule.field);
          expect(left, `${rule.field} = ${v}`).toEqual([]);
        }),
        { numRuns: 60 },
      );
    }
  });
});

describe("the Coupon against the payoff, on the field being committed only", () => {
  it("a Coupon the other rows already pay is raised just above it, so the Spread taking the Coupon keeps a share", () => {
    expect(fix("coupon", 0.01)).toEqual({ value: 0.02001, note: "Raised Above What The Other Rows Pay, 2.001%" });
    expect(fix("coupon", 0)).toEqual({ value: 0.02001, note: "Raised Above What The Other Rows Pay, 2.001%" });
    expect(fix("coupon", -1.025)).toEqual({ value: 0.02001, note: "Raised Above What The Other Rows Pay, 2.001%" });
    expect(fix("coupon", 0.0201)).toBeNull();
  });

  it("with every participation typed, a Coupon the payoff does not pay becomes what it pays", () => {
    const typedTop = withRows((rows) => rows.map((r, i) => (i === 1 && r.kind === "spread" ? { ...r, participation: 8 } : r)));
    expect(fix("coupon", 1.5, typedTop)).toEqual({ value: expect.closeTo(0.82, 12), note: "Set To What The Payoff Pays, 82.000%" });
  });

  it("a Tenor short of the last expiry is raised to reach it", () => {
    const inputs = base();
    const need = daysBetween(TODAY, inputs.expiryDates[5]!);
    expect(fix("tenorDays", 1000, inputs)).toEqual({ value: need, note: `Raised To Reach Expiry 6, ${need.toLocaleString("en-US")}` });
  });
});

describe("payoff rows keep their pair in order", () => {
  it("a Spread's Upper at or below its Lower lands one point above it, a Lower past its Upper one point below", () => {
    expect(fix("payoffRows.0.upper", 120)).toEqual({ value: 126, note: "Raised Above Lower, 126.000%" });
    expect(fix("payoffRows.0.lower", 130)).toEqual({ value: 126, note: "Lowered Below Upper, 126.000%" });
    expect(fix("payoffRows.0.upper", 600)).toEqual({ value: 500, note: "Lowered To The Maximum, 500.000%" });
    expect(fix("payoffRows.0.upper", 128)).toBeNull();
  });

  it("a Spread under one rupee point wide at this start level widens to one point", () => {
    // 125% and 125.0001% of 77,300 both round to 96,625: the Upper moves to the level of 96,626.
    expect(fix("payoffRows.0.upper", 125.0001)).toEqual({ value: 125.0013, note: "Widened To One Point, 125.001%" });
  });

  it("a Step's band ends above 0%: a band at or past its level is lowered below it, a level at its band raised above it", () => {
    expect(fix("payoffRows.2.band", 90)).toEqual({ value: 84, note: "Lowered Below The Level, 84.00%" });
    expect(fix("payoffRows.2.band", 0)).toEqual({ value: 1, note: "Set To The Default, 1.00%" });
    expect(fix("payoffRows.2.level", 0.5)).toEqual({ value: 2, note: "Raised Above The Width, 2.000%" });
  });

  it("a Slope's levels, slope, a participation and the anchor are held to their ranges", () => {
    expect(fix("payoffRows.3.upper", 0)).toEqual({ value: 100, note: "Set To The Default, 100.000%" });
    expect(fix("payoffRows.3.lower", -5)).toEqual({ value: 0, note: "Raised To The Minimum, 0.000%" });
    expect(fix("payoffRows.3.slope", 200)).toEqual({ value: 100, note: "Lowered To The Maximum, 10,000.000%" });
    expect(fix("payoffRows.0.participation", -150)).toEqual({ value: -100, note: "Raised To The Minimum, -10,000.000%" });
    expect(fix("payoffAnchor.value", -2)).toEqual({ value: -1, note: "Raised To The Minimum, -100.000%" });
    // A give-back takes a negative participation: that is in range.
    expect(fix("payoffRows.0.participation", -6)).toBeNull();
  });

  it("whatever is typed in a Spread's Upper, it ends above its Lower and within 500%", () => {
    fc.assert(
      fc.property(fc.double({ min: -600, max: 600, noNaN: true }), (v) => {
        const c = fix("payoffRows.0.upper", v);
        const upper = c ? c.value! : v;
        expect(upper, `upper = ${v}`).toBeGreaterThan(125);
        expect(upper).toBeLessThanOrEqual(500);
      }),
      { numRuns: 300 },
    );
  });
});

describe("option positions", () => {
  const typed = (): DeskInputs => ({ ...base(), positions: base().positions.map((p, i) => (i === 0 ? { ...p, side: "S" as const, quantity: 10.05 } : p)) });

  it("a strike is held above 0% and at most 500%, a zero taking 100%", () => {
    expect(fix("positions.0.percent", 0)).toEqual({ value: 100, note: "Set To The Default, 100.000%" });
    expect(fix("positions.0.percent", -95)).toEqual({ value: 95, note: "Made Positive, 95.000%" });
    expect(fix("positions.0.percent", 900)).toEqual({ value: 500, note: "Lowered To The Maximum, 500.000%" });
  });

  it("a typed quantity is held above 0 and at most 1,000; an automatic one is not typed at all", () => {
    expect(fix("positions.0.quantity", 0, typed())).toEqual({ value: 1, note: "Set To The Default, 1.00" });
    expect(fix("positions.0.quantity", -3, typed())).toEqual({ value: 3, note: "Made Positive, 3.00" });
    expect(fix("positions.0.quantity", 5000, typed())).toEqual({ value: 1000, note: "Lowered To The Maximum, 1,000.00" });
    expect(fix("positions.0.quantity", 3)).toBeNull();
  });

  it("a Buy Or Sell the payoff does not give becomes the one it needs, once every row is in; a typed quantity keeps its side", () => {
    expect(correctSide(base(), 1, "S")).toEqual({ value: "B", note: "Set To Buy, The Payoff Needs It" });
    expect(correctSide(base(), 1, "B")).toBeNull();
    expect(correctSide(withRows((rows) => rows.map((r, i) => (i === 0 && r.kind === "spread" ? { ...r, lower: NaN } : r))), 1, "S")).toBeNull();
    const overridden = { ...base(), positions: base().positions.map((p, i) => (i === 1 ? { ...p, side: "S" as const, quantity: 2 } : p)) };
    expect(correctSide(overridden, 1, "S")).toBeNull();
  });
});

describe("dates", () => {
  it("a Valuation Date after today moves to today, and one on or after Expiry 1 to the day before it", () => {
    expect(correctValuationDate(base(), "2026-11-05", ctx)).toEqual({ value: TODAY, note: "Moved To Today, 28-Oct-2026" });
    expect(correctValuationDate(base(), "2030-04-01", { today: "2031-01-01" })).toEqual({ value: "2030-03-27", note: "Moved Before Expiry 1, 27-Mar-2030" });
    expect(correctValuationDate(base(), "2026-10-27", ctx)).toBeNull();
  });

  it("an expiry moves to its month's last expiry weekday, then after the one before and before the one after", () => {
    // Default expiries: 28-Mar-2030, 25-Jul-2030, 26-Sep-2030, 26-Dec-2030, 24-Apr-2031, 31-Jul-2031.
    expect(correctExpiryDate(base(), 1, "2030-07-10")).toEqual({ value: "2030-07-25", note: "Moved To The Last Thursday, 25-Jul-2030" });
    expect(correctExpiryDate(base(), 1, "2030-02-10")).toEqual({ value: "2030-04-25", note: "Moved After Expiry 1, 25-Apr-2030" });
    expect(correctExpiryDate(base(), 1, "2030-10-10")).toEqual({ value: "2030-08-29", note: "Moved Before Expiry 3, 29-Aug-2030" });
    expect(correctExpiryDate(base(), 0, "2026-09-01")).toEqual({ value: "2026-10-29", note: "Moved After The Valuation Date, 29-Oct-2026" });
    expect(correctExpiryDate(base(), 5, "2033-01-01")).toEqual({ value: "2032-01-29", note: "Moved Before The Maturity, 29-Jan-2032" });
    expect(correctExpiryDate(base(), 1, "2030-07-25")).toEqual({ value: "2030-07-25", note: "" });
  });

  it("Nifty's expiries snap to the last Tuesday", () => {
    const nifty = { ...base(), underlying: "Nifty" as const, expiryDates: ["2030-03-26", "2030-07-30", "2030-09-24", "2030-12-31", "2031-04-29", "2031-07-29"] };
    expect(correctExpiryDate(nifty, 1, "2030-02-10")).toEqual({ value: "2030-04-30", note: "Moved After Expiry 1, 30-Apr-2030" });
  });

  it("with no expiry month between its neighbours an expiry keeps what it had", () => {
    const tight = { ...base(), expiryCount: 3, expiryDates: ["2030-03-28", "2030-04-25", "2030-04-25"] };
    expect(correctExpiryDate({ ...tight, expiryDates: ["2030-03-28", "", "2030-04-25"] }, 1, "2030-03-01")).toEqual({ value: "", note: "Kept, No Expiry Month Between Expiry 1 And Expiry 3" });
  });
});

describe("Run Simulation corrects what is left", () => {
  const broken = (): DeskInputs => ({
    ...base(),
    valuationDate: "2026-11-30",
    coupon: 0.01,
    payoffRows: base().payoffRows.map((r, i) => (i === 2 && r.kind === "step" ? { ...r, band: 0 } : r)),
    positions: base().positions.map((p, i) => (i === 1 ? { ...p, side: "B" as const } : i === 2 ? { ...p, percent: -125 } : p)),
  });

  it("every correctable rule is corrected on the field it names, and the inputs then pass", () => {
    const { inputs, notes } = correctForRun(broken(), ctx);
    expect(validateDeskInputs(inputs, { today: TODAY }).filter((e) => e.kind === "invalid")).toEqual([]);
    expect(inputs.valuationDate).toBe(TODAY);
    expect(inputs.coupon).toBeCloseTo(0.02001, 12);
    expect(inputs.positions[2]!.percent).toBe(125);
    expect(inputs.payoffRows[2]).toMatchObject({ kind: "step", band: 1 });
    expect(notes).toMatchObject({
      valuationDate: "Moved To Today, 28-Oct-2026",
      coupon: "Raised Above What The Other Rows Pay, 2.001%",
      "positions.2.percent": "Made Positive, 125.000%",
      "payoffRows.2.band": "Set To The Default, 1.00%",
    });
  });

  it("a Coupon lowered under the other rows is raised, and the side that then changes is set", () => {
    // At a 2.001% Coupon the top spread pays 0.001%, so the 127% Put sells: a typed Buy there is set to Sell.
    const { inputs, notes } = correctForRun({ ...base(), coupon: 0.01, positions: base().positions.map((p, i) => (i === 1 ? { ...p, side: "B" as const } : p)) }, ctx);
    expect(validateDeskInputs(inputs, { today: TODAY }).filter((e) => e.kind === "invalid")).toEqual([]);
    expect(inputs.coupon).toBeCloseTo(0.02001, 12);
    expect(inputs.positions[1]!.side).toBe("S");
    expect(notes.coupon).toBe("Raised Above What The Other Rows Pay, 2.001%");
    expect(notes["positions.1.side"]).toBe("Set To Sell, The Payoff Needs It");
  });

  it("Blank Inputs stay blank: an empty field is never filled", () => {
    const blank = blankInputs();
    const out = correctForRun(blank, { today: TODAY });
    expect(out.inputs).toBe(blank);
    expect(out.notes).toEqual({});
  });

  it("valid inputs come back unchanged", () => {
    const inputs = base();
    expect(correctForRun(inputs, ctx).inputs).toBe(inputs);
  });

  it("names the rule codes it corrects, and none of the required or structural ones", () => {
    for (const code of ["row-range", "rupee-width", "coupon-unreachable", "coupon-exceeded", "strike-side", "strike-positive", "quantity", "expiry-order", "expiry-maturity"]) expect(CORRECTED_AT_RUN.has(code)).toBe(true);
    for (const code of ["payoff-leg-missing", "leg-duplicate", "payoff-unbounded", "leg-count", "leg-type", "expiry-blank"]) expect(CORRECTED_AT_RUN.has(code)).toBe(false);
  });
});
