import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { parseExpiryPaste, parsePastedDate, parsePositionPaste } from "@/lib/inputs/bulk";
import { blankInputs, defaultDraft } from "@/lib/inputs/draft";
import { addRow } from "@/lib/inputs/positions";
import { checkFieldEdit, numberFieldRules, unlockedSteps, validateDeskInputs } from "@/lib/validation/inputRules";

const TODAY = "2026-10-28";
const ctx = { valuationDate: TODAY, underlying: "Sensex" as const };

describe("pasted dates", () => {
  it("reads the common sheet formats", () => {
    expect(parsePastedDate("2030-04-25")).toBe("2030-04-25");
    expect(parsePastedDate("25-Apr-2030")).toBe("2030-04-25");
    expect(parsePastedDate("25 April 30")).toBe("2030-04-25");
    expect(parsePastedDate("25/04/2030")).toBe("2030-04-25");
    expect(parsePastedDate("25-04-2030")).toBe("2030-04-25");
    expect(parsePastedDate("31-Feb-2030")).toBeNull();
    expect(parsePastedDate("soon")).toBeNull();
  });
});

describe("Bulk Edit Expiries", () => {
  it("takes dates down or across, and moves each to the last Thursday", () => {
    const down = parseExpiryPaste("25-Apr-2030\n1-Jul-2030\n31-Oct-2030", ctx);
    expect(down.ok).toBe(true);
    expect(down.rows.map((r) => r.value)).toEqual(["2030-04-25", "2030-07-25", "2030-10-31"]);
    expect(down.rows[1]!.note).toBe("Moved To 25-Jul-2030");
    const across = parseExpiryPaste("2030-04-25\t2030-07-25", ctx);
    expect(across.rows.map((r) => r.value)).toEqual(["2030-04-25", "2030-07-25"]);
  });

  it("rejects more than 120 rows outright", () => {
    const text = Array.from({ length: 121 }, (_, i) => `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-15`).join("\n");
    const r = parseExpiryPaste(text, ctx);
    expect(r.ok).toBe(false);
    expect(r.rows).toEqual([]);
    expect(r.error).toMatch(/At most 120 expiries/);
  });

  it("flags a date on or before the Valuation Date, out of order, or not a date", () => {
    // 15-Sep-2026 moves to 24-Sep-2026, before the Valuation Date; 01-Oct-2026 would move to 29-Oct-2026 and pass.
    expect(parseExpiryPaste("2026-10-01", ctx).ok).toBe(true);
    const r = parseExpiryPaste("2026-09-15\n2030-07-25\n2030-04-25\nlater", ctx);
    expect(r.ok).toBe(false);
    expect(r.rows.map((x) => x.error ?? null)).toEqual([
      "Falls on or before the Valuation Date.",
      null,
      "Does not fall after the expiry above.",
      "Not a date. Use 25-Apr-2030 or 2030-04-25.",
    ]);
  });
});

describe("Bulk Edit Positions", () => {
  it("takes Level %, Put, Call Or Futures, an optional Buy Or Sell and an optional Quantity, in any order", () => {
    const r = parsePositionPaste("137\tPut\tSell\n127\tPut\n100\tCall\tBuy\t2\n70%\tP\tB\n100\tFutures");
    expect(r.ok).toBe(true);
    expect(r.rows.map((x) => x.value)).toEqual([
      { percent: 137, type: "P", side: "S", quantity: null },
      { percent: 127, type: "P", side: "", quantity: null },
      { percent: 100, type: "C", side: "B", quantity: 2 },
      { percent: 70, type: "P", side: "B", quantity: null },
      { percent: 100, type: "F", side: "", quantity: null },
    ]);
  });

  it("defaults to a Put with its side and quantity from the payoff", () => {
    const r = parsePositionPaste("137\n127\n125");
    expect(r.ok).toBe(true);
    expect(r.rows[0]!.value).toEqual({ percent: 137, type: "P", side: "", quantity: null });
  });

  it("rejects an empty paste, more than 100 rows, a bad level, type, side or quantity", () => {
    expect(parsePositionPaste("").error).toMatch(/Paste one position per line/);
    expect(parsePositionPaste(Array.from({ length: 101 }, (_, i) => String(400 - i)).join("\n")).error).toMatch(/At most 100 positions/);
    const r = parsePositionPaste("137\nabc\n125\t Swap\n85\t Put\t Hold\n84\tPut\tBuy\t0\n600");
    expect(r.rows.map((x) => x.error ?? null)).toEqual([
      null,
      "The level is not a number.",
      "The type must be Put, Call or Futures.",
      "Buy Or Sell must be Buy or Sell, or left out to follow the payoff.",
      "The quantity must be above 0 and at most 1000; Buy Or Sell gives the sign.",
      "The level must be above 0% and at most 500%.",
    ]);
    expect(r.ok).toBe(false);
  });
});

describe("Payoff rows and positions in Blank Inputs", () => {
  it("Blank Inputs starts with no rows and no positions, and asks for a position", () => {
    const errors = validateDeskInputs(blankInputs(), { today: TODAY });
    expect(errors.find((e) => e.field === "positionCount")).toMatchObject({ kind: "required", message: "Add a position, or press Positions From Payoff." });
    expect(errors.some((e) => e.field.startsWith("payoffRows."))).toBe(false);
  });

  it("a new row in Blank Inputs asks for its numbers, and the anchor once there is a row", () => {
    const d = { ...blankInputs(), payoffRows: addRow([], "spread", "blank") };
    const fields = validateDeskInputs(d, { today: TODAY }).filter((e) => e.kind === "required" && e.section === "Payoff Terms").map((e) => e.field);
    expect(fields).toEqual(["payoffRows.0.lower", "payoffRows.0.upper", "payoffRows.0.participation", "payoffAnchor.value"]);
  });
});

describe("Field edits: an invalid value reverts, a valid one sticks", () => {
  const inputs = defaultDraft({ valuationDate: TODAY, spot: 76835.78 });
  const rules = numberFieldRules(inputs);

  it("every rule keeps an in-range value and reverts an out-of-range one", () => {
    for (const rule of rules) {
      fc.assert(
        fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (t) => {
          const lo = rule.minInclusive ? rule.min : rule.min + (rule.max - rule.min) * 1e-6;
          let v = lo + (rule.max - lo) * t;
          if (rule.integer) v = Math.min(rule.max, Math.max(Math.ceil(lo), Math.round(v)));
          if (rule.step) v = Math.max(rule.step, Math.round(v / rule.step) * rule.step);
          if (v > rule.max) return;
          expect(checkFieldEdit(inputs, rule.field, v), `${rule.field} = ${v}`).toBeNull();
        }),
        { numRuns: 40 },
      );
      fc.assert(
        fc.property(fc.double({ min: 1e-6, max: 1e6, noNaN: true }), (gap) => {
          const result = checkFieldEdit(inputs, rule.field, rule.max + gap);
          expect(result, `${rule.field} = max + ${gap}`).not.toBeNull();
          expect(result!.range).toBeTruthy();
        }),
        { numRuns: 20 },
      );
      expect(checkFieldEdit(inputs, rule.field, rule.min - 1)).not.toBeNull();
    }
  });

  it("the hedge strike must be a multiple of 100, and a blank field is kept for Run to report", () => {
    expect(checkFieldEdit(inputs, "hedgeStrike", 77300)).toBeNull();
    expect(checkFieldEdit(inputs, "hedgeStrike", 77350)?.message).toBe("Hedge Strike must be a multiple of 100.");
    expect(checkFieldEdit(inputs, "hedgeStrike", NaN)).toBeNull();
  });

  it("an expiry must fall after the Valuation Date and keep the order", () => {
    expect(checkFieldEdit(inputs, "expiryDates.1", "2026-10-01")?.message).toBe("Expiry 2 must fall after the Valuation Date.");
    expect(checkFieldEdit(inputs, "expiryDates.1", inputs.expiryDates[0]!)?.message).toBe("Expiry 2 must fall after Expiry 1.");
    expect(checkFieldEdit(inputs, "expiryDates.1", inputs.expiryDates[2]!)?.message).toBe("Expiry 2 must fall before Expiry 3.");
    expect(checkFieldEdit(inputs, "expiryDates.1", inputs.expiryDates[1]!)).toBeNull();
  });
});

describe("Fill order", () => {
  it("opens Product Terms after the Underlying and Valuation Date, then Expiries, Positions, Payoff Terms and the rest", () => {
    let d = blankInputs();
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(1);
    d = { ...d, underlying: "Sensex", valuationDate: TODAY };
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(2);
    d = { ...d, notionalCr: 100, tenorDays: 1940, startLevelUplift: 0.006 };
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(3);
    d = { ...d, expiryCount: 2, expiryDates: ["2030-04-25", "2030-07-25"] };
    // No positions yet does not hold Payoff Terms: its rows can fill them with Positions From Payoff.
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(5);
    const full = defaultDraft({ valuationDate: TODAY });
    d = { ...d, positions: [{ percent: NaN, type: "", side: "", quantity: null }] };
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(4);
    d = { ...d, positions: [], payoffRows: addRow([], "slope", "blank") };
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(5);
    d = { ...d, payoffRows: full.payoffRows, payoffAnchor: full.payoffAnchor };
    // Every row in, but still no position: the last three wait for one.
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(5);
    d = { ...d, positions: full.positions };
    expect(unlockedSteps(validateDeskInputs(d, { today: TODAY }))).toBe(8);
  });

  it("a broken rule across fields never locks a later step", () => {
    const full = defaultDraft({ valuationDate: TODAY, spot: 76835.78 });
    const broken = { ...full, payoffRows: full.payoffRows.map((r, i) => (i === 0 && r.kind === "spread" ? { ...r, upper: 120 } : r)) };
    const errors = validateDeskInputs(broken, { today: TODAY });
    expect(errors.some((e) => e.section === "Payoff Terms" && e.kind === "invalid" && e.code === "row-range")).toBe(true);
    expect(unlockedSteps(errors)).toBe(8);
  });
});
