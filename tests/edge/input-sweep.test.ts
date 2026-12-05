import { afterAll, describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { blankInputs, defaultDraft, isPriceable, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";
import { correctForRun } from "@/lib/validation/corrections";
import { numberFieldRules, validateDeskInputs } from "@/lib/validation/inputRules";

import { numbersIn } from "../golden/independent";

/**
 * Every number field of the default product, typed as 0, negative, huge, hugely negative and empty: nothing throws, Run's
 * corrections leave inputs that either price with every number finite or are refused with a message, and an empty field is
 * asked for. Then the Blank Inputs flow, and an expiry on the valuation date or before it.
 */
const TODAY = "2026-10-28";
const SPOT = 76835.78;
const CTX = { today: TODAY, spot: SPOT };
const VALUES = [0, -1, 1e12, -1e12, NaN];
const base = () => defaultDraft({ valuationDate: TODAY, spot: SPOT });

/** A field of the draft by its rule's name, as Run's corrections set it. */
function withNumber(inputs: DeskInputs, field: string, value: number): DeskInputs {
  const position = /^positions\.(\d+)\.(percent|quantity)$/.exec(field);
  if (position) return { ...inputs, positions: inputs.positions.map((p, j) => (j === Number(position[1]) ? { ...p, [position[2]!]: value } : p)) };
  const row = /^payoffRows\.(\d+)\.(\w+)$/.exec(field);
  if (row) return { ...inputs, payoffRows: inputs.payoffRows.map((r, j) => (j === Number(row[1]) ? ({ ...r, [row[2]!]: value } as DeskRow) : r)) };
  if (field === "payoffAnchor.value") return { ...inputs, payoffAnchor: { ...inputs.payoffAnchor, value } };
  return { ...inputs, [field]: value };
}

const outcomes = { priced: 0, refusedWithReason: 0, askedFor: 0 };
const failures: string[] = [];

/** Run as the desk runs it: corrections, then the rules, then the engine. */
function runLikeTheDesk(label: string, d: DeskInputs) {
  const fixed = correctForRun(d, CTX).inputs;
  const errors = validateDeskInputs(fixed, { today: TODAY });
  if (errors.length) {
    if (errors.some((e) => !e.message)) failures.push(`${label}: an error with no message`);
    if (errors.some((e) => e.kind === "required")) outcomes.askedFor += 1;
    else outcomes.refusedWithReason += 1;
    return;
  }
  if (!isPriceable(fixed)) {
    failures.push(`${label}: passes the rules but cannot be priced`);
    return;
  }
  const r = computeHedgingSheet(fixed, seedMarketData());
  if (!r.ok) {
    if (r.errors.some((e) => !e.message)) failures.push(`${label}: an engine error with no message`);
    outcomes.refusedWithReason += 1;
    return;
  }
  // The inputs echoed back are not computed; a decay with no downside slope does not apply, as the PIP's.
  const bad = numbersIn(r).filter(([path, n]) => !Number.isFinite(n) && !path.startsWith("result.inputs.") && !(path === "result.productDescription.greeks.leverage" && r.structure.payoff.leverage == null));
  if (bad.length) failures.push(`${label}: ${bad.slice(0, 3).map(([p]) => p).join(", ")} not finite`);
  else outcomes.priced += 1;
}

describe("Edge · every number field at 0, negative, huge and empty", { timeout: 600_000 }, () => {
  const fields = numberFieldRules(base()).map((r) => r.field);

  it(`all ${fields.length} fields, ${VALUES.length} values each: nothing throws, every outcome priced with finite numbers, refused with a reason, or asked for`, () => {
    for (const field of fields) {
      for (const v of VALUES) {
        const label = `${field} = ${v}`;
        try {
          runLikeTheDesk(label, withNumber(base(), field, v));
        } catch (err) {
          failures.push(`${label}: threw ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(outcomes.priced + outcomes.refusedWithReason + outcomes.askedFor).toBe(fields.length * VALUES.length);
  });

  it("an empty field the product uses is asked for or refused under it, never priced as a number", () => {
    const errorsOn = (field: string, v: number) => validateDeskInputs(withNumber(base(), field, v), { today: TODAY }).filter((e) => e.field === field);
    // A field the product does not use, as the Funding Rate under another Margin Rule, takes no value at all.
    const used = fields.filter((field) => errorsOn(field, -1e12).length > 0 || errorsOn(field, NaN).length > 0);
    expect(fields.length - used.length).toBeLessThanOrEqual(3);
    expect(used.filter((field) => errorsOn(field, NaN).length === 0)).toEqual([]);
  });

  afterAll(() => {
    console.log(`Edge sweep: ${outcomes.priced} priced with finite numbers, ${outcomes.refusedWithReason} refused with a reason, ${outcomes.askedFor} asked for, ${failures.length} failures`);
  });
});

describe("Edge · Blank Inputs and expiries on or before the valuation date", () => {
  it("Blank Inputs asks for every field and nothing throws; the engine is never reached", () => {
    const blank = blankInputs();
    const errors = validateDeskInputs(blank, { today: TODAY });
    expect(errors.length).toBeGreaterThan(10);
    expect(errors.every((e) => e.kind === "required" && e.message)).toBe(true);
    expect(() => correctForRun(blank, CTX)).not.toThrow();
    expect(isPriceable(blank)).toBe(false);
  });

  for (const [what, date] of [
    ["on the valuation date", TODAY],
    ["before it", "2026-01-27"],
  ] as const) {
    it(`an expiry ${what} is refused under its field, and Run's correction moves it after the valuation date and prices`, () => {
      const d = { ...base(), expiryDates: Object.assign([...base().expiryDates], { 0: date }) };
      expect(validateDeskInputs(d, { today: TODAY }).some((e) => e.field === "expiryDates.0")).toBe(true);
      const fixed = correctForRun(d, CTX).inputs;
      expect(fixed.expiryDates[0]! > TODAY).toBe(true);
      expect(validateDeskInputs(fixed, { today: TODAY })).toEqual([]);
      const r = computeHedgingSheet(fixed as DeskInputs & Parameters<typeof computeHedgingSheet>[0], seedMarketData());
      expect(r.ok).toBe(true);
    });
  }
});
