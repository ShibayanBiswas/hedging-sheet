import { describe, expect, it } from "vitest";

import { compilePayoff, MAX_POSITIONS } from "@/lib/engine/payoff";
import { parsePositionPaste } from "@/lib/inputs/bulk";
import { blankInputs, defaultDraft, toDraft, type DeskInputs, type DeskRow } from "@/lib/inputs/draft";
import {
  addPosition,
  addRow,
  draftCurve,
  draftUnits,
  moveRowUp,
  newPosition,
  newRow,
  payoffDigest,
  positionsFromDraft,
  removePosition,
  removeRow,
  rowFilled,
  rowPays,
  setRow,
  setRowKind,
} from "@/lib/inputs/positions";

import { g0Inputs } from "../golden/cases";

/** G0 as the Inputs page holds it: two Spreads, the protection Step and two Slopes, and six Puts that follow the payoff. */
const g0 = (): DeskInputs => toDraft(g0Inputs());
/** G0's units at each kink, highest first: the change in the payoff's slope across the strike, on the rupee strikes. */
const G0_UNITS = [-10.05, 9.05, 1, -25.6, 24, 1];

describe("Payoff rows", () => {
  it("a new row is a neutral one in Default Values and an empty one in Blank Inputs, the Step's band 1 point in both", () => {
    expect(newRow("spread", "default")).toEqual({ kind: "spread", lower: 100, upper: 110, participation: 1 });
    expect(newRow("slope", "default")).toEqual({ kind: "slope", lower: 0, upper: 85, slope: 1 });
    expect(newRow("step", "default")).toEqual({ kind: "step", level: 85, band: 1, size: 0.24 });
    expect(newRow("spread", "blank")).toEqual({ kind: "spread", lower: NaN, upper: NaN, participation: NaN });
    expect(newRow("slope", "blank")).toEqual({ kind: "slope", lower: NaN, upper: null, slope: NaN });
    expect(newRow("step", "blank")).toEqual({ kind: "step", level: NaN, band: 1, size: NaN });
  });

  it("adds at the end, removes by index and sets one row's fields, leaving the others alone", () => {
    const rows = g0().payoffRows;
    const added = addRow(rows, "step", "default");
    expect(added).toHaveLength(rows.length + 1);
    expect(added.at(-1)).toEqual(newRow("step", "default"));
    expect(rows).toHaveLength(5);
    const removed = removeRow(rows, 0);
    expect(removed).toEqual(rows.slice(1));
    const set = setRow(rows, 1, { participation: 8 } as Partial<DeskRow>);
    expect(set[1]).toEqual({ ...rows[1], participation: 8 });
    expect(set.filter((_, i) => i !== 1)).toEqual(rows.filter((_, i) => i !== 1));
  });

  it("a row is filled once every number is in; a blank Spread participation and a Slope with no upper limit count as in", () => {
    expect(rowFilled({ kind: "spread", lower: 125, upper: 127, participation: null })).toBe(true);
    expect(rowFilled({ kind: "spread", lower: 125, upper: 127, participation: NaN })).toBe(false);
    expect(rowFilled({ kind: "spread", lower: NaN, upper: 127, participation: 1 })).toBe(false);
    expect(rowFilled({ kind: "slope", lower: 160, upper: null, slope: 1 })).toBe(true);
    expect(rowFilled({ kind: "slope", lower: 0, upper: NaN, slope: 1 })).toBe(false);
    expect(rowFilled({ kind: "step", level: 85, band: 1, size: NaN })).toBe(false);
    for (const kind of ["spread", "slope", "step"] as const) expect(rowFilled(newRow(kind, "blank")), kind).toBe(false);
  });

  it("each row pays what the Pays column shows, read out from the Start Level, and nothing until its numbers are in", () => {
    expect(rowPays({ kind: "spread", lower: 125, upper: 127, participation: 1 })).toBeCloseTo(0.02, 12);
    expect(rowPays({ kind: "spread", lower: 127, upper: 137, participation: 10.05 })).toBeCloseTo(1.005, 12);
    expect(rowPays({ kind: "step", level: 85, band: 1, size: 0.24 })).toBe(-0.24);
    expect(rowPays({ kind: "slope", lower: 0, upper: 85, slope: 1.6 })).toBeCloseTo(-1.36, 12);
    expect(rowPays({ kind: "slope", lower: 0, upper: 70, slope: -1 })).toBeCloseTo(0.7, 12);
    expect(rowPays({ kind: "slope", lower: 160, upper: null, slope: 1 })).toBeNaN();
    expect(rowPays({ kind: "spread", lower: 127, upper: 137, participation: null })).toBeNaN();
    expect(rowPays({ kind: "step", level: NaN, band: 1, size: 0.24 })).toBeNaN();
  });
});

describe("Option positions", () => {
  it("a new position is a Put at 100% that follows the payoff in Default Values, and empty in Blank Inputs", () => {
    expect(newPosition("default")).toEqual({ percent: 100, type: "P", side: "", quantity: null });
    expect(newPosition("blank")).toEqual({ percent: NaN, type: "", side: "", quantity: null });
  });

  it("adds up to 100 positions and no more, and removes by index", () => {
    let positions = g0().positions;
    while (positions.length < MAX_POSITIONS) positions = addPosition(positions, "default");
    expect(MAX_POSITIONS).toBe(100);
    expect(addPosition(positions, "default")).toBe(positions);
    expect(removePosition(positions, 0)).toHaveLength(99);
    expect(removePosition(g0().positions, 0).map((p) => p.percent)).toEqual([127, 125, 85, 84, 70]);
  });
});

describe("The payoff the rows give", () => {
  it("G0's curve kinks at its six strikes, with no slope left above them", () => {
    const curve = draftCurve(g0())!;
    expect(curve.start).toBe(77300);
    expect(curve.kinks).toEqual([70, 84, 85, 125, 127, 137]);
    expect(curve.sigmaInf).toBe(0);
  });

  it("is not known until every row is in", () => {
    const d = g0();
    expect(draftCurve({ ...d, payoffRows: setRow(d.payoffRows, 0, { lower: NaN }) })).toBeNull();
    expect(draftCurve({ ...d, payoffRows: addRow(d.payoffRows, "spread", "blank") })).toBeNull();
  });

  it("gives each position its units, the slope change across its strike, once every strike and type is in", () => {
    const units = draftUnits(g0())!;
    units.units.forEach((u, i) => expect(u).toBeCloseTo(G0_UNITS[i]!, 12));
    expect(units.residualFutures).toBe(0);
    expect(units.errors).toEqual([]);
    const d = g0();
    expect(draftUnits({ ...d, positions: d.positions.map((p, i) => (i === 2 ? { ...p, type: "" as const } : p)) })).toBeNull();
    expect(draftUnits({ ...d, positions: d.positions.map((p, i) => (i === 2 ? { ...p, percent: NaN } : p)) })).toBeNull();
  });

  it("Positions From Payoff puts an automatic Put at each kink, highest first", () => {
    expect(positionsFromDraft(g0())).toEqual([137, 127, 125, 85, 84, 70].map((percent) => ({ percent, type: "P", side: "", quantity: null })));
    expect(positionsFromDraft({ ...g0(), payoffRows: addRow(g0().payoffRows, "spread", "blank") })).toBeNull();
  });

  it("and a Futures position at 100% for a payoff that keeps rising", () => {
    const d = g0();
    const rising = { ...d, payoffRows: [...d.payoffRows, { kind: "slope" as const, lower: 160, upper: null, slope: 1 }] };
    const filled = positionsFromDraft(rising)!;
    expect(filled.map((p) => `${p.percent} ${p.type}`)).toEqual(["160 P", "137 P", "127 P", "125 P", "85 P", "84 P", "70 P", "100 F"]);
    expect(filled.every((p) => p.side === "" && p.quantity === null)).toBe(true);
  });
});

describe("Payoff digest", () => {
  it("G0: the kinks 137% to 70% with their units, the Coupon reached, cash 102.5%, protection 15% and no futures left over", () => {
    const digest = payoffDigest(g0());
    expect(digest.kinks.map((k) => k.level)).toEqual([137, 127, 125, 85, 84, 70]);
    digest.kinks.forEach((k, i) => expect(k.units).toBeCloseTo(G0_UNITS[i]!, 12));
    expect(digest.reach).toBeCloseTo(1.025, 12);
    expect(digest.mismatch).toBe(false);
    expect(digest.cash).toBeCloseTo(1.025, 12);
    expect(digest.max).toBeCloseTo(1.025, 12);
    expect(digest.min).toBeCloseTo(-0.9, 12);
    expect(digest.protection).toBeCloseTo(0.15, 12);
    expect(digest.leverage).toBeCloseTo(1.6, 12);
    expect(digest.lossLevel).toBeNull();
    expect(digest.residual).toBe(0);
  });

  it("is empty with no rows, and leaves the cash and residual out until every position is in", () => {
    expect(payoffDigest(blankInputs())).toMatchObject({ reach: null, cash: null, protection: null, residual: null, kinks: [] });
    const d = g0();
    const half = payoffDigest({ ...d, positions: d.positions.map((p, i) => (i === 0 ? { ...p, type: "" as const } : p)) });
    expect(half.kinks).toHaveLength(6);
    expect(half.cash).toBeNull();
    expect(half.residual).toBeNull();
  });
});

describe("Bulk Edit Positions", () => {
  it("reads a level, a type, an optional side and an optional quantity per line", () => {
    const r = parsePositionPaste("137\tPut\tSell\n100\tFutures\n90\tCall\tBuy\t2.5");
    expect(r.ok).toBe(true);
    expect(r.rows.map((x) => x.value)).toEqual([
      { percent: 137, type: "P", side: "S", quantity: null },
      { percent: 100, type: "F", side: "", quantity: null },
      { percent: 90, type: "C", side: "B", quantity: 2.5 },
    ]);
  });
});

describe("Changing a row's kind and moving it", () => {
  const book = (rows: Parameters<typeof setRowKind>[0]) => compilePayoff(rows, { kind: "start", value: 0 }, NaN, 10000, true);
  const at = (rows: Parameters<typeof setRowKind>[0], s: number) => book(rows).bookValue(s);

  it("keeps what the row pays in the book: Spread and Slope swap participation and slope, a Step is its band's ramp", () => {
    const spread = [{ kind: "spread" as const, lower: 100, upper: 110, participation: 2 }];
    const slope = setRowKind(spread, 0, "slope");
    expect(slope[0]).toEqual({ kind: "slope", lower: 100, upper: 110, slope: 2 });
    const step = setRowKind(spread, 0, "step");
    expect(step[0]).toEqual({ kind: "step", level: 110, band: 10, size: 0.2 });
    for (const s of [0.5, 1, 1.05, 1.1, 1.5]) {
      expect(at(slope, s)).toBeCloseTo(at(spread, s), 12);
      expect(at(step, s)).toBeCloseTo(at(spread, s), 12);
    }
    expect(setRowKind(step, 0, "spread")[0]).toEqual({ kind: "spread", lower: 100, upper: 110, participation: 2 });
  });

  it("leaves blank what the new kind cannot take: a Slope from 0% has no Spread Lower, an unbounded Slope no Step", () => {
    expect(setRowKind([{ kind: "slope", lower: 0, upper: 85, slope: 1.6 }], 0, "spread")[0]).toMatchObject({ kind: "spread", upper: 85, participation: 1.6 });
    expect((setRowKind([{ kind: "slope", lower: 0, upper: 85, slope: 1.6 }], 0, "spread")[0] as { lower: number }).lower).toBeNaN();
    expect((setRowKind([{ kind: "slope", lower: 100, upper: null, slope: 1 }], 0, "step")[0] as { level: number }).level).toBeNaN();
    expect((setRowKind([{ kind: "spread", lower: 127, upper: 137, participation: null }], 0, "slope")[0] as { slope: number }).slope).toBeNaN();
  });

  it("moves a row up, the first stays first, and the payoff does not change", () => {
    const rows = defaultDraft({ valuationDate: "2026-10-27" }).payoffRows;
    const moved = moveRowUp(rows, 3);
    expect(moved[2]).toEqual(rows[3]);
    expect(moved[3]).toEqual(rows[2]);
    expect(moveRowUp(rows, 0)).toBe(rows);
    expect(book(moved).kinks).toEqual(book(rows).kinks);
  });
});
