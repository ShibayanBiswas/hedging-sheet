import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { seedMarketData } from "@/lib/engine/defaults";
import { buildHedgingExcel } from "@/lib/excel/build-hedging-excel";
import { tabSpecs } from "@/lib/exports/tab-specs";
import type { DeskInputs } from "@/lib/inputs/draft";
import { tabPdfProps } from "@/lib/pdf/tab-pdf-props";

import { fixtureDraft, pricedDraft } from "../helpers/draft-run";

const market = seedMarketData();
const history = { fileDate: "2026-10-27" };
const CALCULATED = "fetched from the NSE FOVOLT file of 27-Oct-2026.";
const EDITED = "as edited on the Inputs tab.";

/** The Logic Atlas Volatility stage's description, wherever the export has it. */
const volatilityDescription = (specs: ReturnType<typeof tabSpecs>) => {
  const flows = specs.find((s) => s.id === "atlas-flows") as Extract<(typeof specs)[number], { columns: unknown }>;
  return String(flows.rows.find((row) => row.title === "Volatility")!.description);
};

describe("Logic Atlas export names the volatility source as the page does", () => {
  // The downloads read a run's inputs as the Inputs page holds them: payoff rows and positions.
  const calculated = fixtureDraft();

  it("the specs name the NSE FOVOLT file for a fetched volatility", () => {
    expect(calculated.dailyVolSource).toBe("calculated");
    expect(volatilityDescription(tabSpecs("logic-atlas", { result: null, inputs: calculated, market, history }))).toContain(CALCULATED);
  });

  it("the specs still say edited for an edited volatility, with the file known", () => {
    const edited = { ...calculated, dailyVolSource: "overridden" } as DeskInputs;
    expect(volatilityDescription(tabSpecs("logic-atlas", { result: null, inputs: edited, market, history }))).toContain(EDITED);
  });

  it("the specs name the FOVOLT rule on the Yahoo closes when NSE's file could not be read, in the stage, the insight and the Inputs sheet", () => {
    const yahoo = { source: "yahoo-closes" as const, fileDate: "2026-10-27" };
    expect(volatilityDescription(tabSpecs("logic-atlas", { result: null, inputs: calculated, market, history: yahoo }))).toContain(
      "calculated by the FOVOLT rule on the Yahoo closes to 27-Oct-2026, as the NSE FOVOLT file could not be read.",
    );
    const insights = tabSpecs("logic-atlas", { result: pricedDraft(), inputs: calculated, market, history: yahoo });
    expect(JSON.stringify(insights)).toContain("FOVOLT Rule On Yahoo Closes gives an annual volatility of");
    const inputsTab = JSON.stringify(tabSpecs("inputs", { result: null, inputs: calculated, market, history: yahoo }));
    expect(inputsTab).toContain("FOVOLT Rule On Yahoo Closes · 27-Oct-2026");
    expect(JSON.stringify(tabSpecs("inputs", { result: null, inputs: calculated, market, history }))).toContain("NSE FOVOLT · 27-Oct-2026");
  });

  it("the PDF props carry the same words", () => {
    const props = tabPdfProps("logic-atlas", { result: null, inputs: calculated, market, history, runAt: null, now: new Date("2026-10-28T04:30:00.000Z") });
    expect(JSON.stringify(props.blocks)).toContain(CALCULATED);
  });

  it("the Excel Logic Atlas sheet carries the same words", () => {
    const wb = new ExcelJS.Workbook();
    buildHedgingExcel(wb, pricedDraft(), null, { market, history, runAt: "28-Oct-2026 · 10:00:00 am IST" });
    const texts: string[] = [];
    wb.getWorksheet("Logic Atlas")!.eachRow((row) => row.eachCell((cell) => texts.push(String(cell.value))));
    expect(texts.join(" ")).toContain(CALCULATED);
    expect(texts.join(" ")).not.toContain(EDITED);
  });
});
