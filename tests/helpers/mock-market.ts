/**
 * The market and inputs exactly as the app sees them in mock mode, for fixture scripts and unit tests:
 * the seeded surface and parameters after the dataset route and the client normalise them, and the
 * Blank Inputs fill fixture turned into inputs the way the form parses each field.
 */
import { autoHedgeStrike, normalizePricingParams } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import { snapExpiry } from "@/lib/engine/schedule";
import type { HedgeInputs, MarketData, PricingInputs, PricingParams, Underlying, VolSurface } from "@/lib/engine/types";
import { forwardMarket, normalizeVolSurface } from "@/lib/engine/vol-surface";
import { blankInputs, isPriceable, type DeskInputs } from "@/lib/inputs/draft";
import { addPosition, addRow, positionsFromDraft, setRow, type RowKind } from "@/lib/inputs/positions";
import { numberFieldRules } from "@/lib/validation/inputRules";

import blankFill from "../fixtures/blank-valid-fill.json";
import defaults from "../fixtures/default-inputs.json";
import pricingParams from "../fixtures/pricing-params.json";
import surface from "../fixtures/surface.json";

const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** /api/dataset reads the seeded documents, normalises them and sends JSON; the client normalises the surface again. */
export function fixtureMarket(): MarketData {
  const { monthKey, ...params } = pricingParams as PricingParams & { monthKey: string };
  void monthKey;
  const sent = roundTrip({ surface: normalizeVolSurface(surface as unknown as VolSurface), params: normalizePricingParams(params) });
  return { surface: normalizeVolSurface(sent.surface), params: sent.params };
}

/** Default Values mode at the mock clock. */
export function mockDefaultInputs(): HedgeInputs {
  return defaults.inputs as unknown as HedgeInputs;
}

/**
 * Blank Inputs after typing blank-valid-fill.json, the way the page takes each entry: percent fields are typed as % and stored
 * as decimals; a value of "click" presses that button (Add Spread, From Coupon, Positions From Payoff).
 */
export function blankFillInputs(fill = blankFill.fill as Array<[string, string]>): DeskInputs & PricingInputs {
  let d: DeskInputs = blankInputs();
  for (const [testId, text] of fill) {
    if (text === "click") {
      const kind = /^payoff-add-(spread|slope|step)$/.exec(testId);
      const fromCoupon = /^payoff-(\d+)-from-coupon$/.exec(testId);
      if (kind) d = { ...d, payoffRows: addRow(d.payoffRows, kind[1] as RowKind, "blank") };
      else if (fromCoupon) d = { ...d, payoffRows: setRow(d.payoffRows, Number(fromCoupon[1]), { participation: null }) };
      else if (testId === "positions-add") d = { ...d, positions: addPosition(d.positions, "blank") };
      else if (testId === "positions-from-payoff") d = { ...d, positions: positionsFromDraft(d) ?? d.positions };
      else throw new Error(`No button ${testId}`);
      continue;
    }
    const key = testId.replace(/^input-/, "");
    const row = /^payoffRows-(\d+)-(\w+)$/.exec(key);
    const position = /^positions-(\d+)-(\w+)$/.exec(key);
    if (key === "underlying") d = { ...d, underlying: text as Underlying };
    else if (key === "productName") d = { ...d, productName: text };
    else if (key === "valuationDate") d = { ...d, valuationDate: text };
    else if (key === "expiryCount") {
      const n = Number(text);
      d = { ...d, expiryCount: n, expiryDates: Array.from({ length: n }, (_, i) => d.expiryDates[i] ?? "") };
    } else if (key.startsWith("expiryDates-")) {
      const dates = [...d.expiryDates];
      dates[Number(key.split("-")[1])] = d.underlying ? snapExpiry(text, d.underlying) : text;
      d = { ...d, expiryDates: dates };
    } else if (position && (position[2] === "type" || position[2] === "side")) {
      d = { ...d, positions: d.positions.map((p, i) => (i === Number(position[1]) ? { ...p, [position[2]!]: text } : p)) };
    } else {
      const field = key.replace(/-/g, ".");
      const rule = numberFieldRules(d).find((r) => r.field === field);
      const typed = Number(text.replace(/,/g, ""));
      const value = rule?.percent ? typed / 100 : typed;
      if (row) d = { ...d, payoffRows: setRow(d.payoffRows, Number(row[1]), { [row[2]!]: value }) };
      else if (position) d = { ...d, positions: d.positions.map((p, i) => (i === Number(position[1]) ? { ...p, [position[2]!]: value } : p)) };
      else if (field === "payoffAnchor.value") d = { ...d, payoffAnchor: { ...d.payoffAnchor, value } };
      else d = { ...d, [field]: value };
      if (field === "dailyVol") d = { ...d, dailyVolSource: "overridden" };
      // A typed hedge strike turns Auto off, as the field does.
      if (field === "hedgeStrike") d = { ...d, hedgeStrikeAuto: false };
    }
    if (d.hedgeStrikeAuto && d.underlying && Number.isFinite(d.spot)) d = { ...d, hedgeStrike: autoHedgeStrike(d.spot, d.underlying) };
  }
  if (!isPriceable(d)) throw new Error("The fill leaves the inputs unpriceable.");
  return d;
}

/** Run Simulation: the engine on the forward market at the valuation date. */
export function priceLikeTheApp<I extends PricingInputs>(inputs: I) {
  const r = computeHedgingSheet(inputs, forwardMarket(fixtureMarket(), inputs.valuationDate));
  if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
  return r;
}
