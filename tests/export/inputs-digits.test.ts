import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import type { HedgeInputs } from "@/lib/engine/types";
import { buildHedgingExcel } from "@/lib/excel/build-hedging-excel";
import { tabSpecs } from "@/lib/exports/tab-specs";
import type { DeskInputs, DeskRow } from "@/lib/inputs/draft";
import { cellKey, displayCell, type AnySpec } from "@/lib/tables";

import { fixtureDraft, pricedDraft } from "../helpers/draft-run";

const market = seedMarketData();

/**
 * The Inputs tab of the default book in the payoff rows and positions layout. Every value it shares with the strike layout
 * of commit 7c799d4 is the value printed there: the spot, start level, strikes in points, quantities (a Sell's -10.050 now
 * 10.050 with Sell), rates and expiries. Participations, slopes and jumps print as a % to 2 decimals, as the page shows them.
 * The volatility is now fetched from NSE FOVOLT, and there is no History Window.
 */
const DEFAULT_BOOK: Record<string, string> = {
  "Underlying::Value": "Sensex",
  "Valuation Date::Value": "27-Oct-2026",
  "Sensex Spot::Value": "82,000.00",
  "Start Level::Value": "82,500",
  "Hedge Strike::Value": "82,500",
  "Hedge Strike Source::Value": "Auto From Spot",
  "Product Name::Value": "Structured Product",
  "Notional In Crore::Value": "100.00",
  "Tenor In Days::Value": "1,940",
  "Coupon::Value": "102.50%",
  "Start Level Uplift::Value": "0.60%",
  "Start Level Rounding::Value": "100",
  "Start Level Rounds::Value": "Up",
  "Start Level Offset Applies::Value": "After Rounding",
  "Start Level Offset::Value": "0",
  "Rupee Strikes::Value": "Rounded To Whole Points",
  "Row 1::Row": "Row 1",
  "Row 1::Kind": "Spread",
  "Row 1::From % Or At %": "125.000",
  "Row 1::To % Or Width %": "127.000",
  "Row 1::Participation, Slope Or Jump": "100.00%",
  "Row 1::Pays": "2.000%",
  "Row 2::Row": "Row 2",
  "Row 2::Kind": "Spread",
  "Row 2::From % Or At %": "127.000",
  "Row 2::To % Or Width %": "137.000",
  "Row 2::Participation, Slope Or Jump": "1,005.00%",
  "Row 2::Pays": "100.500%",
  "Row 3::Row": "Row 3",
  "Row 3::Kind": "Step",
  "Row 3::From % Or At %": "85.000",
  "Row 3::To % Or Width %": "1.000",
  "Row 3::Participation, Slope Or Jump": "24.00%",
  "Row 3::Pays": "-24.000%",
  "Row 4::Row": "Row 4",
  "Row 4::Kind": "Slope",
  "Row 4::From % Or At %": "0.000",
  "Row 4::To % Or Width %": "85.000",
  "Row 4::Participation, Slope Or Jump": "160.00%",
  "Row 4::Pays": "-136.000%",
  "Row 5::Row": "Row 5",
  "Row 5::Kind": "Slope",
  "Row 5::From % Or At %": "0.000",
  "Row 5::To % Or Width %": "70.000",
  "Row 5::Participation, Slope Or Jump": "-100.00%",
  "Row 5::Pays": "70.000%",
  "Payoff Anchor::Value": "Return At Start Level",
  "Anchor Return::Value": "0.00%",
  "Cash Part::Value": "102.50%",
  "Maximum Return::Value": "102.50%",
  "Minimum Return::Value": "-90.00%",
  "Protection::Value": "15.00%",
  "Level Of A 100% Loss::Value": "-",
  "Residual Futures::Value": "0.00",
  "Position 1::Position": "Position 1",
  "Position 1::Strike %": "137.00",
  "Position 1::Level In Points": "113,025",
  "Position 1::Put, Call Or Futures": "Put",
  "Position 1::Buy Or Sell": "Sell",
  "Position 1::Quantity": "10.050",
  "Position 1::Quantity Source": "From The Payoff",
  "Position 1::Bid Or Offer": "Surface",
  "Position 2::Position": "Position 2",
  "Position 2::Strike %": "127.00",
  "Position 2::Level In Points": "104,775",
  "Position 2::Put, Call Or Futures": "Put",
  "Position 2::Buy Or Sell": "Buy",
  "Position 2::Quantity": "9.050",
  "Position 2::Quantity Source": "From The Payoff",
  "Position 2::Bid Or Offer": "Surface",
  "Position 3::Position": "Position 3",
  "Position 3::Strike %": "125.00",
  "Position 3::Level In Points": "103,125",
  "Position 3::Put, Call Or Futures": "Put",
  "Position 3::Buy Or Sell": "Buy",
  "Position 3::Quantity": "1.000",
  "Position 3::Quantity Source": "From The Payoff",
  "Position 3::Bid Or Offer": "Surface",
  "Position 4::Position": "Position 4",
  "Position 4::Strike %": "85.00",
  "Position 4::Level In Points": "70,125",
  "Position 4::Put, Call Or Futures": "Put",
  "Position 4::Buy Or Sell": "Sell",
  "Position 4::Quantity": "25.600",
  "Position 4::Quantity Source": "From The Payoff",
  "Position 4::Bid Or Offer": "Surface",
  "Position 5::Position": "Position 5",
  "Position 5::Strike %": "84.00",
  "Position 5::Level In Points": "69,300",
  "Position 5::Put, Call Or Futures": "Put",
  "Position 5::Buy Or Sell": "Buy",
  "Position 5::Quantity": "24.000",
  "Position 5::Quantity Source": "From The Payoff",
  "Position 5::Bid Or Offer": "Surface",
  "Position 6::Position": "Position 6",
  "Position 6::Strike %": "70.00",
  "Position 6::Level In Points": "57,750",
  "Position 6::Put, Call Or Futures": "Put",
  "Position 6::Buy Or Sell": "Buy",
  "Position 6::Quantity": "1.000",
  "Position 6::Quantity Source": "From The Payoff",
  "Position 6::Bid Or Offer": "Surface",
  "Expiry 1 · Observation::Expiry": "Expiry 1 · Observation",
  "Expiry 1 · Observation::Date": "28-Mar-2030",
  "Expiry 2 · Observation::Expiry": "Expiry 2 · Observation",
  "Expiry 2 · Observation::Date": "27-Jun-2030",
  "Expiry 3 · Observation And Hedge Option Expiry::Expiry": "Expiry 3 · Observation And Hedge Option Expiry",
  "Expiry 3 · Observation And Hedge Option Expiry::Date": "26-Sep-2030",
  "Expiry 4 · Observation::Expiry": "Expiry 4 · Observation",
  "Expiry 4 · Observation::Date": "26-Dec-2030",
  "Expiry 5 · Observation::Expiry": "Expiry 5 · Observation",
  "Expiry 5 · Observation::Date": "27-Mar-2031",
  "Expiry 6 · Observation::Expiry": "Expiry 6 · Observation",
  "Expiry 6 · Observation::Date": "31-Jul-2031",
  "NBFC Rate::Value": "8.00%",
  "Premium Growth Rate Source::Value": "Auto: Forward Sell Rate Plus Spread",
  "Premium Growth Rate::Value": "6.50%",
  "Margin Growth Rate::Value": "6.579%",
  "Sensex Daily Volatility::Value": "0.900%",
  "Sensex Annual Volatility::Value": "17.194%",
  "Volatility Source::Value": "Fetched",
  "Transaction Cost::Value": "2.25%",
  "Issuance Cost::Value": "0.13%",
  "Margin Cost::Value": "0.00%",
  "Exposure Margin::Value": "5.00%",
  "Futures Margin::Value": "20.00%",
  "Exchange Forward Rate::Value": "3.48%",
  "Exchange Discount Rate::Value": "3.48%",
  "Stressed Forward Rate::Value": "3.48%",
  "Stressed Discount Rate::Value": "3.48%",
  "Shock Sigmas::Value": "6.00",
  "Shock Days::Value": "2",
  "Volatility Multiplier::Value": "1.25",
  "Margin Rule::Value": "MTM 0% Row",
  "Forward Growth Rule::Value": "Valuation Month Fwd Sell Rate",
  "Rate Cap While Selling Forward::Value": "Last Curve Point",
};

/** Every cell of the Inputs tab as it prints, by row and column label. */
function printed(specs: AnySpec[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const spec of specs) {
    if ("items" in spec) for (const item of spec.items) out[cellKey(item.label, "Value")] = displayCell(item.value, item.kind, item.digits).text;
    else if ("columns" in spec)
      for (const row of spec.rows) for (const c of spec.columns) out[cellKey(String(row[spec.columns[0]!.key]), c.label)] = displayCell(row[c.key] ?? null, c.kind, c.digits).text;
  }
  return out;
}

/** The fixture product's Inputs tab: its older strike fields give the payoff rows and positions, and the typed fields go on top. */
const inputsTab = (typed: Partial<DeskInputs> = {}, strikes: Partial<HedgeInputs> = {}) =>
  printed(tabSpecs("inputs", { result: null, inputs: { ...fixtureDraft(strikes), ...typed }, market }));

/** The fixture's payoff rows with one row's fields typed. */
const rowsWith = (i: number, patch: Record<string, number>) => fixtureDraft().payoffRows.map((r, j) => (j === i ? ({ ...r, ...patch } as DeskRow) : r));

describe("Inputs tab export prints what the field holds", () => {
  it("does not round a typed floor strike of 72.5% to 73%", () => {
    const out = inputsTab({}, { strikePercents: [137, 127, 125, 85, 84, 72.5] });
    expect(out[cellKey("Position 6", "Strike %")]).toBe("72.50");
    expect(out[cellKey("Row 5", "To % Or Width %")]).toBe("72.500");
  });

  it("prints typed percents and numbers to their third decimal, in all of the groups", () => {
    const out = inputsTab({
      spot: 76835.125,
      nbfcRate: 0.06125,
      premiumRate: 0.06525,
      coupon: 1.02125,
      // The decay and the units below the floor are the two Slope rows' slopes now.
      payoffRows: rowsWith(3, { slope: 1.625 }).map((r, j) => (j === 4 ? ({ ...r, slope: -0.875 } as DeskRow) : r)),
      startLevelUplift: 0.00625,
      notionalCr: 100.125,
      transactionCost: 0.02255,
      issuanceCost: 0.00135,
      exposureMargin: 0.05125,
      futuresMargin: 0.20125,
      exchangeForwardRate: 0.03485,
      stressSigmas: 6.125,
      stressVolMultiplier: 1.125,
    });
    expect(out).toMatchObject({
      [cellKey("Sensex Spot", "Value")]: "76,835.125",
      [cellKey("NBFC Rate", "Value")]: "6.125%",
      [cellKey("Premium Growth Rate", "Value")]: "6.525%",
      [cellKey("Coupon", "Value")]: "102.125%",
      [cellKey("Row 4", "Participation, Slope Or Jump")]: "162.50%",
      [cellKey("Row 5", "Participation, Slope Or Jump")]: "-87.50%",
      [cellKey("Start Level Uplift", "Value")]: "0.625%",
      [cellKey("Notional In Crore", "Value")]: "100.125",
      [cellKey("Transaction Cost", "Value")]: "2.255%",
      [cellKey("Issuance Cost", "Value")]: "0.135%",
      [cellKey("Exposure Margin", "Value")]: "5.125%",
      [cellKey("Futures Margin", "Value")]: "20.125%",
      [cellKey("Exchange Forward Rate", "Value")]: "3.485%",
      [cellKey("Shock Sigmas", "Value")]: "6.125",
      [cellKey("Volatility Multiplier", "Value")]: "1.125",
    });
  });

  it("widens the strike column for a typed strike, prints a typed participation, and the terms derived from them", () => {
    const out = inputsTab({}, { strikePercents: [137.125, 127, 125, 85, 84.5, 70], participations: [1.125, null] });
    expect(out[cellKey("Position 1", "Strike %")]).toBe("137.125");
    expect(out[cellKey("Position 2", "Strike %")]).toBe("127.000");
    expect(out[cellKey("Row 2", "To % Or Width %")]).toBe("137.125");
    expect(out[cellKey("Row 1", "Participation, Slope Or Jump")]).toBe("112.50%");
    expect(out[cellKey("Protection", "Value")]).toBe("15.00%");
    expect(inputsTab({}, { strikePercents: [137, 127, 125, 84.5, 83, 70] })[cellKey("Protection", "Value")]).toBe("15.50%");
  });

  it("stops at 3 decimals for a value with more", () => {
    expect(inputsTab({ nbfcRate: 0.0612345 })[cellKey("NBFC Rate", "Value")]).toBe("6.123%");
  });

  it("prints a calculated top spread participation to the decimals the page shows it at", () => {
    // The page shows a participation from the Coupon as a % to 2 decimals, as the field does.
    const value = inputsTab({})[cellKey("Row 2", "Participation, Slope Or Jump")]!;
    expect(value).toMatch(/^[\d,]+\.\d{2}%$/);
    expect(value).toBe("1,005.00%");
  });

  it("writes the same decimals to Excel, with the value in full", () => {
    const wb = new ExcelJS.Workbook();
    buildHedgingExcel(wb, pricedDraft({ strikePercents: [137, 127, 125, 85, 84, 72.5] }), null);
    let cell: ExcelJS.Cell | undefined;
    wb.getWorksheet("Inputs")!.eachRow((row) => {
      if (row.getCell(1).value === "Position 6") cell = row.getCell(2);
    });
    expect(cell!.value).toBeCloseTo(72.5, 12);
    expect(cell!.numFmt).toBe("#,##0.00");
  });

  it("the default book prints as it always has", () => {
    expect(inputsTab({})).toEqual(DEFAULT_BOOK);
  });
});
