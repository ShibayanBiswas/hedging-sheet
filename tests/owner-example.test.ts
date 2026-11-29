import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import type { PricingInputs } from "@/lib/engine/types";
import type { DeskInputs, DeskRow } from "@/lib/inputs/draft";
import { addRow, payoffDigest, positionsFromDraft, removeRow, setRow } from "@/lib/inputs/positions";
import { validateDeskInputs } from "@/lib/validation/inputRules";

import { fixtureDraft } from "./helpers/draft-run";

/**
 * The Payoff Terms panel the owner pasted on 29 Nov 2026, row for row, and what it must give: Cash Part 102.50%, Return Range
 * 102.50% to −90.00%, Protection 15.00%, Level Of A 100% Loss Never, Residual Futures 0, and the kinks 137 Sell 10.05, 127 Buy
 * 9.05, 125 Buy 1, 85 Sell 25.6, 84 Buy 24, 70 Buy 1. Then every edit recomputes the digest, with no button.
 */
const ROWS: DeskRow[] = [
  { kind: "spread", lower: 125, upper: 127, participation: 1 },
  { kind: "spread", lower: 127, upper: 137, participation: null },
  { kind: "step", level: 85, band: 1, size: 0.24 },
  { kind: "slope", lower: 0, upper: 85, slope: 1.6 },
  { kind: "slope", lower: 0, upper: 70, slope: -1 },
];

function example(): DeskInputs {
  const d = fixtureDraft();
  const draft: DeskInputs = { ...d, coupon: 1.025, payoffRows: ROWS, payoffAnchor: { kind: "start", value: 0 }, positions: [] };
  return { ...draft, positions: positionsFromDraft(draft)! };
}

const kinkText = (d: DeskInputs) => payoffDigest(d).kinks.map((k) => `${+k.level.toFixed(4)} ${k.units < 0 ? "Sell" : "Buy"} ${+Math.abs(k.units).toFixed(4)}`);

describe("the owner's pasted example", () => {
  it("gives the panel the owner saw", () => {
    const d = example();
    const g = payoffDigest(d);
    // The Spread taking its participation from the Coupon pays 100.5%: (102.5% − 2%) ÷ 10%.
    expect(g.reach).toBeCloseTo(1.025, 12);
    expect(g.cash).toBeCloseTo(1.025, 12);
    expect(g.max).toBeCloseTo(1.025, 12);
    expect(g.min).toBeCloseTo(-0.9, 12);
    expect(g.protection).toBeCloseTo(0.15, 12);
    expect(g.lossLevel).toBeNull();
    expect(g.residual).toBeCloseTo(0, 12);
    expect(kinkText(d)).toEqual(["137 Sell 10.05", "127 Buy 9.05", "125 Buy 1", "85 Sell 25.6", "84 Buy 24", "70 Buy 1"]);
    expect(d.positions.map((p) => `${p.percent} ${p.type}`)).toEqual(["137 P", "127 P", "125 P", "85 P", "84 P", "70 P"]);
  });

  it("prices end to end with no error", () => {
    const r = computeHedgingSheet(example() as unknown as PricingInputs, seedMarketData());
    expect(r.ok ? [] : r.errors.map((e) => e.message)).toEqual([]);
    if (r.ok) expect(r.structure.strikes.map((s) => +s.units.toFixed(9))).toEqual([-10.05, 9.05, 1, -25.6, 24, 1]);
  });

  it("recomputes on every edit: a level, a participation, a slope, a size, the anchor, the Coupon, a row's kind", () => {
    const d = example();
    const at = (patch: Partial<DeskInputs>) => payoffDigest({ ...d, ...patch });
    expect(at({ payoffRows: setRow(d.payoffRows, 1, { upper: 147 }) }).kinks[0]).toEqual({ level: 147, units: expect.closeTo(-(1.025 - 0.02) / 0.2, 9) });
    expect(at({ payoffRows: setRow(d.payoffRows, 0, { participation: 2 }) }).kinks.find((k) => k.level === 125)!.units).toBeCloseTo(2, 12);
    // The Step stays 24%: −0.24 at 85%, −1.2 × 15% to 70%, then −0.2 × 70% to 0.
    expect(at({ payoffRows: setRow(d.payoffRows, 3, { slope: 1.2 }) }).min).toBeCloseTo(-0.24 - 1.2 * 0.15 - 0.2 * 0.7, 12);
    expect(at({ payoffRows: setRow(d.payoffRows, 2, { size: 0.12 }) }).kinks.find((k) => k.level === 84)!.units).toBeCloseTo(12, 12);
    // A 5% return at the start level lifts the whole payoff; the Spread from the Coupon still tops out at the Coupon, so it
    // takes 5 points less: (102.5% − 5% − 2%) ÷ 10% = 9.55.
    const lifted = at({ payoffAnchor: { kind: "start", value: 0.05 } });
    expect(lifted.kinks[0]!.units).toBeCloseTo(-9.55, 9);
    expect(lifted.min).toBeCloseTo(-0.85, 12);
    // A new Coupon moves the derived participation, so the top kink and the cash part.
    expect(at({ coupon: 1.2 }).kinks[0]!.units).toBeCloseTo(-(1.2 - 0.02) / 0.1, 9);
    expect(at({ coupon: 1.2 }).cash).toBeCloseTo(1.2, 12);
    // Row 5 as a Spread of the same range instead of a Slope.
    const spread = setRow(d.payoffRows, 4, { kind: "spread", lower: 50, upper: 70, participation: -1 } as Partial<DeskRow>);
    expect(at({ payoffRows: spread }).kinks.map((k) => k.level)).toEqual([137, 127, 125, 85, 84, 70, 50]);
  });

  it("adds, removes and reorders rows: the order of the rows never changes the payoff", () => {
    const d = example();
    const base = kinkText(d);
    expect(kinkText({ ...d, payoffRows: [...d.payoffRows].reverse() })).toEqual(base);
    expect(kinkText({ ...d, payoffRows: [d.payoffRows[3]!, d.payoffRows[0]!, d.payoffRows[4]!, d.payoffRows[2]!, d.payoffRows[1]!] })).toEqual(base);
    const fewer = removeRow(d.payoffRows, 4);
    expect(kinkText({ ...d, payoffRows: fewer })).toEqual(["137 Sell 10.05", "127 Buy 9.05", "125 Buy 1", "85 Sell 25.6", "84 Buy 24"]);
    const more = setRow(addRow(d.payoffRows, "slope", "default"), 5, { lower: 150, upper: null, slope: 0.5 });
    expect(payoffDigest({ ...d, payoffRows: more }).max).toBeNull();
  });

  it("names a bad entry inline: a row's Upper under its Lower, and a blank slope", () => {
    const d = example();
    const upper = validateDeskInputs({ ...d, payoffRows: setRow(d.payoffRows, 0, { upper: 120 }) }, { today: "2026-11-29" });
    expect(upper.find((e) => e.field === "payoffRows.0.upper")?.message).toBe("Row 1 Upper Must Be Above Lower");
    const blank = validateDeskInputs({ ...d, payoffRows: setRow(d.payoffRows, 3, { slope: NaN }) }, { today: "2026-11-29" });
    expect(blank.find((e) => e.field === "payoffRows.3.slope")?.kind).toBe("required");
  });
});
