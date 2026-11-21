import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { rateCapSellingForward } from "@/lib/engine/rates";
import { EXPIRY_WEEKDAY, medianExpiryIndex, WEEKDAY_NAMES } from "@/lib/engine/schedule";
import { deriveTerms, isCustomBook, rupeeStrike, startLevel, strikeUnits } from "@/lib/engine/structure";
import type { HedgingResult, MarketData } from "@/lib/engine/types";
import { DEEP_MONEYNESS, pricingRowForMonth, referencePriceForUnderlying } from "@/lib/engine/vol-surface";
import { fullDigits } from "@/lib/format";
import { inputHash } from "@/lib/input-hash";
import { underlyingName, type DeskInputs } from "@/lib/inputs/draft";
import { atlasInsights, atlasOutputs, atlasStages, type VolHistory } from "@/lib/logic-atlas";
import { NOT_USED, outputTables, type AnySpec, type CellValue, type KeyValueSpec, type TableSpec } from "@/lib/tables";
import { UNDERLYINGS } from "@/lib/underlyings";
import { VOLATILITY_SOURCE_LABEL, volatilityStatusText } from "@/lib/volatility-source";
import type { ExportTab } from "@/lib/exports/tab-list";

export { EXPORT_TABS, type ExportTab } from "@/lib/exports/tab-list";

export const AUDIT_SHEET = "Audit";

export type ExportContext = {
  /** The last run when it still matches the inputs; tabs that need a run export nothing without it. */
  result: HedgingResult | null;
  inputs: DeskInputs;
  market: MarketData;
  /** Where a daily volatility that was not typed came from, which the Inputs tab and the Logic Atlas name. */
  history?: VolHistory | null;
  /** A run exists but the inputs have moved on: what waits for a run says so, as the page does. */
  staleRun?: boolean;
  /** The market the run used, when `market` is the one on the page now: the Insights quote it, as the page does. */
  runMarket?: MarketData;
};

const num = (v: number): CellValue => (Number.isFinite(v) ? v : null);
const text = (v: string | null | undefined): CellValue => (v ? v : null);

function inFull(item: KeyValueSpec["items"][number]): KeyValueSpec["items"][number] {
  if (typeof item.value !== "number" || (item.kind !== "percent" && item.kind !== "number")) return item;
  return { ...item, digits: fullDigits([item.kind === "percent" ? item.value * 100 : item.value], item.digits) };
}

/** Edited for a typed volatility; otherwise its source and date as the Volatility card notes them, NSE FOVOLT or the FOVOLT rule on the Yahoo closes. */
function volSourceCell(i: DeskInputs, history: VolHistory | null | undefined): CellValue {
  if (!Number.isFinite(i.dailyVol)) return null;
  if (i.dailyVolSource !== "calculated") return "Edited";
  return history?.fileDate ? `${VOLATILITY_SOURCE_LABEL[history.source ?? "nse-fovolt"]} · ${formatDate(history.fileDate)}` : volatilityStatusText(history?.source);
}

/** The Inputs tab: the seven groups, with expiries and strikes as tables. */
function inputsSpecs(i: DeskInputs, history?: VolHistory | null): AnySpec[] {
  const u = underlyingName(i);
  const n = Number.isInteger(i.expiryCount) ? i.expiryCount : 0;
  const hedge = i.hedgeExpiryIndex ?? medianExpiryIndex(n);
  const start = Number.isFinite(i.spot) && Number.isFinite(i.startLevelUplift) ? startLevel(i) : NaN;
  const k = i.strikePercents;
  const ready = Number.isFinite(start) && [...k, i.coupon, i.decay, i.floorUnits].every(Number.isFinite) && i.participations.every((p) => p == null || Number.isFinite(p));
  const units = ready && k.length ? strikeUnits(i, start) : [];
  const terms = deriveTerms(i);
  const has = k.length > 0;
  const kv = (id: string, title: string, items: KeyValueSpec["items"]): KeyValueSpec => ({ id, title, items: items.map(inFull) });
  // A Custom Option Book lists its legs in place of the strikes and spreads, and marks the product terms it does not use.
  const custom = isCustomBook(i);
  const legs = i.customLegs ?? [];
  const customStrikes: TableSpec = {
    id: "inputs-strikes",
    title: "3 Strikes And Spreads · Custom Option Book",
    note: "Each leg is priced as typed: a call is a real call, with no futures leg. Quantity is in units per start level of notional.",
    columns: [
      { key: "leg", label: "Leg", kind: "text" },
      { key: "level", label: "Level %", kind: "number", digits: fullDigits(legs.map((l) => l.percent)) },
      { key: "points", label: "Level In Points", kind: "integer" },
      { key: "type", label: "Option Type", kind: "text" },
      { key: "side", label: "Buy Or Sell", kind: "text" },
      { key: "quantity", label: "Quantity", kind: "number", digits: fullDigits(legs.map((l) => l.quantity)) },
    ],
    rows: legs.map((l, j) => ({
      leg: `Leg ${j + 1}`,
      level: num(l.percent),
      points: Number.isFinite(start) && Number.isFinite(l.percent) ? rupeeStrike(start, l.percent) : null,
      type: l.optionType === "C" ? "Call" : l.optionType === "P" ? "Put" : null,
      side: l.side === "B" ? "Buy" : l.side === "S" ? "Sell" : null,
      quantity: num(l.quantity),
    })),
  };
  const notUsed = (label: string): KeyValueSpec["items"][number] => ({ label, value: NOT_USED, kind: "text" });
  const specs: AnySpec[] = [
    kv("inputs-market", "1 Underlying And Market", [
      { label: "Underlying", value: text(i.underlying), kind: "text" },
      { label: "Valuation Date", value: text(i.valuationDate), kind: "date" },
      { label: `${u} Spot`, value: num(i.spot), kind: "number" },
      { label: "Start Level", value: num(start), kind: "integer" },
      { label: "Hedge Strike", value: num(i.hedgeStrike), kind: "integer" },
      { label: "Hedge Strike Source", value: i.hedgeStrikeAuto ? "Auto From Spot" : "Typed", kind: "text" },
    ]),
    {
      id: "inputs-expiries",
      title: "2 Observation Expiries",
      note: i.underlying ? `Every expiry is the last ${WEEKDAY_NAMES[EXPIRY_WEEKDAY[i.underlying]]} of its month.` : undefined,
      columns: [
        { key: "expiry", label: "Expiry", kind: "text" },
        { key: "date", label: "Date", kind: "date" },
      ],
      rows: Array.from({ length: n }, (_, j) => ({
        expiry: j === hedge ? `Expiry ${j + 1} · Observation And Hedge Option Expiry` : `Expiry ${j + 1} · Observation`,
        date: isValidYmd(i.expiryDates[j]) ? i.expiryDates[j]! : null,
      })),
    },
    custom ? customStrikes : {
      id: "inputs-strikes",
      title: "3 Strikes And Spreads",
      columns: [
        { key: "strike", label: "Strike", kind: "text" },
        { key: "level", label: "Level %", kind: "number", digits: fullDigits(k) },
        { key: "points", label: "Level In Points", kind: "integer" },
        { key: "type", label: "Option Type", kind: "text" },
        { key: "side", label: "Buy Or Sell", kind: "text" },
        { key: "units", label: "Units", kind: "number", digits: 3 },
      ],
      rows: k.map((pct, j) => ({
        strike: `Strike ${j + 1}`,
        level: num(pct),
        points: Number.isFinite(start) && Number.isFinite(pct) ? rupeeStrike(start, pct) : null,
        type: i.strikeOptionTypes[j] === "C" ? "Call" : i.strikeOptionTypes[j] === "P" ? "Put" : null,
        side: i.strikeSides[j] === "B" ? "Buy" : i.strikeSides[j] === "S" ? "Sell" : null,
        units: units.length ? num(units[j]!) : null,
      })),
    },
    {
      id: "inputs-spreads",
      title: "Spreads",
      columns: [
        { key: "spread", label: "Spread", kind: "text" },
        { key: "buy", label: "Buy Level", kind: "percent", digits: fullDigits(terms.spreads.map((s) => s.buy * 100)) },
        { key: "sell", label: "Sell Level", kind: "percent", digits: fullDigits(terms.spreads.map((s) => s.sell * 100)) },
        // Typed rates only: the page rounds the calculated top spread to 2 decimals, so it never widens the column.
        { key: "participation", label: "Participation Rate", kind: "number", digits: fullDigits(i.participations.map((p) => p ?? NaN)) },
      ],
      rows: has ? terms.spreads.map((s, j) => ({ spread: `Spread ${j + 1}`, buy: num(s.buy), sell: num(s.sell), participation: num(s.participation) })) : [],
    },
    kv("inputs-rates", "4 Rates", [
      { label: "NBFC Rate", value: num(i.nbfcRate), kind: "percent" },
      { label: "Premium Growth Rate", value: num(i.premiumRate), kind: "percent" },
      { label: "Margin Growth Rate", value: num(i.marginGrowthRate), kind: "percent", digits: 3 },
    ]),
    kv("inputs-terms", "5 Product Terms", [
      ...(custom
        ? [notUsed(`Target ${u} Rise`), notUsed("Coupon"), notUsed("Protection"), notUsed("Decay"), notUsed("Decay Floor Level"), notUsed("Decay Reduction Below Floor")]
        : ([
            { label: `Target ${u} Rise`, value: has ? num(terms.target) : null, kind: "percent" },
            { label: "Coupon", value: num(i.coupon), kind: "percent" },
            { label: "Protection", value: has ? num(terms.protection) : null, kind: "percent" },
            { label: "Decay", value: num(i.decay), kind: "number" },
            { label: "Decay Floor Level", value: has ? num(terms.floorLevel) : null, kind: "percent", digits: 0 },
            { label: "Decay Reduction Below Floor", value: num(i.floorUnits), kind: "number" },
          ] satisfies KeyValueSpec["items"])),
      { label: "Tenor In Days", value: num(i.tenorDays), kind: "integer" },
      { label: "Start Level Uplift", value: num(i.startLevelUplift), kind: "percent" },
      { label: "Notional In Crore", value: num(i.notionalCr), kind: "number" },
    ]),
    kv("inputs-volatility", "6 Volatility", [
      { label: `${u} Daily Volatility`, value: num(i.dailyVol), kind: "percent", digits: 3 },
      { label: `${u} Annual Volatility`, value: num(annualVolFromDaily(i.dailyVol)), kind: "percent", digits: 3 },
      { label: "Volatility Source", value: volSourceCell(i, history), kind: "text" },
    ]),
    kv("inputs-desk", "7 Margin And Desk Terms", [
      { label: "Transaction Cost", value: num(i.transactionCost), kind: "percent" },
      { label: "Issuance Cost", value: num(i.issuanceCost), kind: "percent" },
      { label: "Margin Cost", value: num(i.marginCost), kind: "percent" },
      { label: "Exposure Margin", value: num(i.exposureMargin), kind: "percent" },
      { label: "Futures Margin", value: num(i.futuresMargin), kind: "percent" },
      { label: "Exchange Forward Rate", value: num(i.exchangeForwardRate), kind: "percent" },
      { label: "Exchange Discount Rate", value: num(i.exchangeDiscountRate), kind: "percent" },
      { label: "Stressed Forward Rate", value: num(i.stressedForwardRate), kind: "percent" },
      { label: "Stressed Discount Rate", value: num(i.stressedDiscountRate), kind: "percent" },
      { label: "Shock Sigmas", value: num(i.stressSigmas), kind: "number" },
      { label: "Shock Days", value: num(i.stressDays), kind: "integer" },
      { label: "Volatility Multiplier", value: num(i.stressVolMultiplier), kind: "number" },
    ]),
  ];
  return custom ? specs.filter((spec) => spec.id !== "inputs-spreads") : specs;
}

/** The Market Data tab: headline, the surface with its reference strikes, the parameters and the rate curve. */
function marketDataSpecs(market: MarketData, i: Pick<DeskInputs, "valuationDate" | "premiumRate" | "underlying">): AnySpec[] {
  const s = market.surface;
  const p = market.params;
  const u = i.underlying || UNDERLYINGS[0];
  const row = pricingRowForMonth(s.pricingParams, i.valuationDate);
  const deep = s.moneyness.find((m) => Math.abs(m - DEEP_MONEYNESS) < 1e-9) ?? s.moneyness[0] ?? NaN;
  const columns: TableSpec["columns"] = [
    { key: "row", label: "Expiry", kind: "text" },
    { key: "deep", label: "Deep", kind: "number" },
    ...s.moneyness.map((m, c) => ({ key: `m${c}`, label: `${Math.round(m * 100)}%`, kind: "number" as const })),
  ];
  const strikeRows = UNDERLYINGS.map((name) => {
    const ref = referencePriceForUnderlying(s, name);
    const out: Record<string, CellValue> = { row: `${name} Strikes`, deep: ref > 0 ? deep * ref : null };
    s.moneyness.forEach((m, c) => (out[`m${c}`] = ref > 0 ? m * ref : null));
    return out;
  });
  const volRows = s.expiries.map((e, r) => {
    const out: Record<string, CellValue> = { row: formatDate(e), deep: num(s.volsPercent[r]?.[0] ?? NaN) };
    s.moneyness.forEach((_, c) => (out[`m${c}`] = num(s.volsPercent[r]?.[c + 1] ?? NaN)));
    return out;
  });
  return [
    {
      id: "md-headline",
      title: "Headline",
      items: [
        { label: "Surface", value: s.label.replace(" Volatility Surface", ""), kind: "text" },
        { label: "Bid Or Offer", value: p.bidOffer === "O" ? "Offer" : "Bid", kind: "text" },
        { label: "Expiry Rows", value: s.expiries.length, kind: "integer" },
        { label: "Strike Columns", value: s.moneyness.length, kind: "integer" },
        { label: `Reference ${u} Price`, value: referencePriceForUnderlying(s, u) || null, kind: "number" },
        { label: "Forward Sell Rate This Month", value: row?.fwdSellRate ?? null, kind: "percent" },
      ],
    },
    { id: "md-strikes", title: "Reference Strikes", columns: columns.map((c) => (c.key === "row" ? { ...c, label: "Underlying" } : c)), rows: strikeRows },
    // Its own table: a volatility shows up to 3 decimals, where a strike in the same column stays at 2.
    { id: "md-surface", title: "Volatility Surface", note: "Volatility in %. Deep reads the 55% column.", columns: columns.map((c) => (c.kind === "number" ? { ...c, kind: "vol" as const } : c)), rows: volRows },
    {
      id: "md-params",
      title: "Surface Parameters",
      items: [
        { label: "Volatility Bump", value: row?.volBump ?? null, kind: "percent" },
        { label: "Incremental Margin", value: row?.incMargin ?? null, kind: "percent" },
        { label: "Full Margin", value: row?.fullMargin ?? null, kind: "percent" },
        { label: "Margin Cost", value: row?.marginCost ?? null, kind: "percent" },
        { label: "Forward Sell Rate", value: row?.fwdSellRate ?? null, kind: "percent" },
        { label: "Dividend Bid Or Offer Factor", value: p.dividendBidOfferMultiplier, kind: "number" },
        { label: "Rate Cap While Buying Forward", value: p.rateCapBuyingForward, kind: "percent" },
        { label: "Rate Cap While Selling Forward", value: Number.isFinite(i.premiumRate) ? rateCapSellingForward(p, i.premiumRate) : null, kind: "percent" },
      ],
    },
    {
      id: "md-rate-curve",
      title: "Rate Curve Points",
      columns: [
        { key: "years", label: "Tenor In Years", kind: "number" },
        { key: "rate", label: "Rate %", kind: "number" },
      ],
      rows: p.rateCurve.map((pt) => ({ years: pt.years, rate: pt.ratePercent })),
    },
  ];
}

/** The Logic Atlas tab: Flows, Insights and Outputs, as the page shows them. */
function logicAtlasSpecs(ctx: ExportContext): AnySpec[] {
  const run = ctx.result ? { result: ctx.result, market: ctx.runMarket ?? ctx.market } : null;
  const stages = atlasStages(ctx.inputs, run, { market: ctx.market, history: ctx.history });
  const titles = Object.fromEntries(stages.map((s) => [s.id, s.title]));
  const names = (ids: string[]) => (ids.length ? ids.map((id) => titles[id]).join(", ") : null);
  const pending = ctx.staleRun ? "Inputs Changed · Run Again" : "Waiting For Run Simulation";
  const insights = atlasInsights(run, ctx.history);
  return [
    {
      id: "atlas-flows",
      title: "Flows",
      columns: [
        { key: "title", label: "Stage", kind: "text" },
        { key: "kind", label: "Type", kind: "text" },
        { key: "description", label: "Description", kind: "text" },
        { key: "uses", label: "Uses", kind: "text" },
        { key: "feeds", label: "Feeds", kind: "text" },
        { key: "rule", label: "Rule", kind: "text" },
        { key: "last", label: "Last Run", kind: "text" },
      ],
      rows: stages.map((s) => ({
        title: s.title,
        kind: s.kind,
        description: s.description,
        uses: names(s.uses),
        feeds: names(s.feeds),
        rule: s.rule,
        last: s.lastRun ? s.lastRun.map((v) => `${v.label} ${v.value}`).join(" · ") : pending,
      })),
    },
    insights.length
      ? { id: "atlas-insights", title: "Insights", items: insights.map((x) => ({ label: x.title, value: x.text, kind: "text" as const })) }
      : { id: "atlas-insights", title: "Insights", items: [{ label: "Insights", value: "Run Simulation To See Insights", kind: "text" as const }] },
    {
      id: "atlas-outputs",
      title: "Outputs",
      columns: [
        { key: "tab", label: "Tab", kind: "text" },
        { key: "values", label: "Headline", kind: "text" },
      ],
      rows: atlasOutputs(ctx.result).map((o) => ({ tab: o.title, values: o.values.length ? o.values.map((v) => `${v.label} ${v.value}`).join(" · ") : pending })),
    },
  ];
}

/** The tables of one tab, as the page shows them. Output tabs without a current run have none. */
export function tabSpecs(tab: ExportTab, ctx: ExportContext): AnySpec[] {
  if (tab === "inputs") return inputsSpecs(ctx.inputs, ctx.history);
  if (tab === "market-data") return marketDataSpecs(ctx.market, ctx.inputs);
  if (tab === "logic-atlas") return logicAtlasSpecs(ctx);
  return ctx.result ? outputTables(ctx.result)[tab] : [];
}

/** The Audit sheet: when and on what the run was made, then every input it used. */
export function auditSpecs(r: HedgingResult, market: MarketData, runAt: string, history?: VolHistory | null): AnySpec[] {
  const i = r.inputs;
  return [
    {
      id: "audit-run",
      title: "Run",
      items: [
        { label: "Run At", value: runAt, kind: "text" },
        { label: "Input Hash", value: inputHash(i), kind: "text" },
        { label: "Surface", value: market.surface.label.replace(" Volatility Surface", ""), kind: "text" },
        { label: "Goal Seek Iterations", value: r.diagnostics.solverIterations, kind: "integer" },
        { label: "Inbuilt", value: r.summary.actualInbuilt, kind: "percent", digits: 3 },
      ],
    },
    ...inputsSpecs({ ...i }, history),
  ];
}
