import { describe, expect, it } from "vitest";

import { autoHedgeStrike, DEFAULT_TERMS, defaultInputs } from "@/lib/engine/defaults";
import { rupeeStrike, startLevel, strikeUnits } from "@/lib/engine/structure";
import { deriveInputs } from "@/lib/inputs/derive";
import { blankInputs, defaultDraft, type DeskInputs } from "@/lib/inputs/draft";
import { draftUnits } from "@/lib/inputs/positions";
import { fmtNumber } from "@/lib/format";

/** One edit as the desk provider applies it. */
const apply = (prev: DeskInputs, patch: Partial<DeskInputs>) => deriveInputs(prev, { ...prev, ...patch });

describe("Hedge Strike Auto", () => {
  it("Nifty is the spot plus 150, Sensex the spot times 1.006, each rounded up to the next 100", () => {
    expect(autoHedgeStrike(23960.6, "Nifty")).toBe(24200);
    expect(autoHedgeStrike(24264.858285714286, "Nifty")).toBe(24500);
    expect(autoHedgeStrike(76799, "Sensex")).toBe(77300);
    expect(autoHedgeStrike(74000, "Sensex")).toBe(74500);
  });
});

describe("Blank Inputs Fill The Calculated Fields Once There Is A Spot", () => {
  const picked = apply(apply(blankInputs(), { underlying: "Nifty" }), { valuationDate: "2026-11-05" });

  it("Waits For The Spot: No Hedge Strike, No Start Level Uplift", () => {
    expect(picked.hedgeStrike).toBeNaN();
    expect(picked.startLevelUplift).toBeNaN();
  });

  it("A Typed Or Fetched Spot Brings The Hedge Strike And The Start Level", () => {
    const withSpot = apply(picked, { spot: 23960.6 });
    expect(withSpot.hedgeStrike).toBe(24200);
    expect(withSpot.hedgeStrikeAuto).toBe(true);
    expect(withSpot.startLevelUplift).toBe(DEFAULT_TERMS.startLevelUplift);
    // Pricer B5 = ROUNDUP(23,960.60 × 1.006, −2)
    expect(startLevel(withSpot)).toBe(24200);
    expect(fmtNumber(withSpot.spot, 2)).toBe("23,960.60");
  });

  it("A Spot Typed Before The Underlying Still Gets Its Hedge Strike", () => {
    const spotFirst = apply(blankInputs(), { spot: 74000 });
    expect(spotFirst.hedgeStrike).toBeNaN();
    expect(apply(spotFirst, { underlying: "Sensex" }).hedgeStrike).toBe(74500);
  });

  it("A Typed Uplift Is Kept, And Clearing It Leaves It Empty Until The Spot Changes", () => {
    const typed = apply(apply(picked, { startLevelUplift: 0.01 }), { spot: 24000 });
    expect(typed.startLevelUplift).toBe(0.01);
    const cleared = apply(typed, { startLevelUplift: NaN });
    expect(cleared.startLevelUplift).toBeNaN();
    expect(apply(cleared, { spot: 24100 }).startLevelUplift).toBe(DEFAULT_TERMS.startLevelUplift);
  });

  it("A Typed Hedge Strike Turns Auto Off And Stays", () => {
    const typed = apply(apply(picked, { spot: 23960.6 }), { hedgeStrike: 24000, hedgeStrikeAuto: false });
    expect(apply(typed, { spot: 24500 }).hedgeStrike).toBe(24000);
  });
});

describe("Option Positions Level In Points And Quantities In Blank Inputs", () => {
  const start = 24200;
  /** Blank Inputs with G0's payoff rows and positions typed in, the Coupon still empty. */
  const rowsTyped = (inputs: DeskInputs): DeskInputs => {
    const g0 = defaultDraft({ valuationDate: "2026-11-05", spot: 23960.6 });
    return { ...inputs, payoffRows: g0.payoffRows, payoffAnchor: g0.payoffAnchor, positions: g0.positions };
  };

  it("Level In Points Is ROUND(Start Level × Level %, 0), Pricer Row 19", () => {
    expect(rupeeStrike(start, 137)).toBe(33154);
    expect(rupeeStrike(start, 85)).toBe(20570);
  });

  it("Quantities Show Once Every Row And Strike Is In; A Spread Taking The Coupon Waits For The Coupon", () => {
    const blank = { ...rowsTyped(blankInputs()), spot: 23960.6, startLevelUplift: 0.006 };
    expect(blank.coupon).toBeNaN();
    const units = draftUnits(blank)!.units;
    expect(units).toHaveLength(6);
    // The 137% and 127% Puts hang on the top spread's participation, which needs the Coupon.
    expect(units.slice(2).every(Number.isFinite)).toBe(true);
    expect(units.slice(0, 2).every(Number.isNaN)).toBe(true);
    const withCoupon = { ...blank, coupon: 1.025 };
    const defaults = defaultInputs({ valuationDate: "2026-11-05", spot: 23960.6 });
    draftUnits(withCoupon)!.units.forEach((u, i) => expect(u).toBeCloseTo(strikeUnits(defaults, startLevel(defaults))[i]!, 9));
  });

  it("Entered Terms Change The Quantities", () => {
    const typed = { ...rowsTyped(blankInputs()), spot: 23960.6, startLevelUplift: 0.006, coupon: 1.1 };
    const other = { ...typed, coupon: 1.025 };
    expect(draftUnits(typed)!.units[0]).not.toBeCloseTo(draftUnits(other)!.units[0]!, 6);
  });

  it("Stay Empty Until Every Row And Each Position's Strike And Type Are In", () => {
    const typed = { ...rowsTyped(blankInputs()), spot: 23960.6, startLevelUplift: 0.006, coupon: 1.025 };
    expect(draftUnits({ ...typed, payoffRows: typed.payoffRows.map((r, i) => (i === 0 && r.kind === "spread" ? { ...r, lower: NaN } : r)) })).toBeNull();
    expect(draftUnits({ ...typed, positions: typed.positions.map((p, i) => (i === 0 ? { ...p, type: "" as const } : p)) })).toBeNull();
    expect(draftUnits({ ...typed, positions: typed.positions.map((p, i) => (i === 0 ? { ...p, percent: NaN } : p)) })).toBeNull();
  });
});
