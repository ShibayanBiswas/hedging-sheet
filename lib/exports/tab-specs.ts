import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { rateCapSellingForward } from "@/lib/engine/rates";
import { EXPIRY_WEEKDAY, medianExpiryIndex, WEEKDAY_NAMES } from "@/lib/engine/schedule";
import { rupeeStrike } from "@/lib/engine/structure";
import type { HedgingResult, MarketData } from "@/lib/engine/types";
import { DEEP_MONEYNESS, isReferencePrice, pricingRowForMonth, referencePriceForUnderlying, withReferencePrices } from "@/lib/engine/vol-surface";
import { fullDigits } from "@/lib/format";
import { inputHash } from "@/lib/input-hash";
import { draftOf, underlyingName, type DeskInputs, type DeskPosition } from "@/lib/inputs/draft";
import { draftCurve, draftStart, draftUnits, payoffDigest, rowPays } from "@/lib/inputs/positions";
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

/** The Inputs tab: the eight groups, with the payoff rows, positions and expiries as tables. */
function inputsSpecs(i: DeskInputs, history?: VolHistory | null): AnySpec[] {
  const u = underlyingName(i);
  const n = Number.isInteger(i.expiryCount) ? i.expiryCount : 0;
  const hedge = i.hedgeExpiryIndex ?? medianExpiryIndex(n);
  const start = draftStart(i);
  const kv = (id: string, title: string, items: KeyValueSpec["items"]): KeyValueSpec => ({ id, title, items: items.map(inFull) });
  const curve = draftCurve(i);
  const units = draftUnits(i);
  const digest = payoffDigest(i);
  const rows = i.payoffRows;
  const positions = i.positions;
  const kindName = { spread: "Spread", slope: "Slope", step: "Step" } as const;
  const typeName = (t: DeskPosition["type"]) => (t === "C" ? "Call" : t === "P" ? "Put" : t === "F" ? "Futures" : null);
  const ruleName = MARGIN_RULE_NAMES[i.marginRule];
  return [
    kv("inputs-market", "1 Underlying And Market", [
      { label: "Underlying", value: text(i.underlying), kind: "text" },
      { label: "Valuation Date", value: text(i.valuationDate), kind: "date" },
      { label: `${u} Spot`, value: num(i.spot), kind: "number" },
      { label: "Start Level", value: num(start), kind: "integer" },
      { label: "Hedge Strike", value: num(i.hedgeStrike), kind: "integer" },
      { label: "Hedge Strike Source", value: i.hedgeStrikeAuto ? "Auto From Spot" : "Typed", kind: "text" },
      // A Reference Price typed on Market Data, over the surface's own: recorded as edited.
      ...UNDERLYINGS.flatMap((name) => {
        const v = i.referencePriceOverrides?.[name];
        return isReferencePrice(v)
          ? [
              { label: `Reference ${name} Price`, value: v, kind: "number" as const },
              { label: `Reference ${name} Price Source`, value: "Edited", kind: "text" as const },
            ]
          : [];
      }),
    ]),
    kv("inputs-terms", "2 Product Terms", [
      { label: "Product Name", value: text(i.productName), kind: "text" },
      { label: "Notional In Crore", value: num(i.notionalCr), kind: "number" },
      { label: "Tenor In Days", value: num(i.tenorDays), kind: "integer" },
      { label: "Coupon", value: num(i.coupon), kind: "percent" },
      { label: "Start Level Uplift", value: num(i.startLevelUplift), kind: "percent" },
      { label: "Start Level Rounding", value: num(i.startLevelRounding), kind: "integer" },
      { label: "Start Level Rounds", value: i.startLevelDirection === "down" ? "Down" : "Up", kind: "text" },
      { label: "Start Level Offset", value: num(i.startLevelOffset), kind: "integer" },
      { label: "Start Level Offset Applies", value: i.startLevelOffsetBefore ? "Before Rounding" : "After Rounding", kind: "text" },
      { label: "Rupee Strikes", value: i.roundRupeeStrikes ? "Rounded To Whole Points" : "Not Rounded", kind: "text" },
    ]),
    {
      id: "inputs-expiries",
      title: "3 Observation Expiries",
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
    {
      id: "inputs-positions",
      title: "4 Option Positions",
      note: "Each quantity follows the payoff unless typed: the change in its slope across the strike, measured on the rupee strikes. Buy Or Sell gives a typed quantity's sign.",
      columns: [
        { key: "position", label: "Position", kind: "text" },
        { key: "level", label: "Strike %", kind: "number", digits: fullDigits(positions.map((p) => p.percent)) },
        { key: "points", label: "Level In Points", kind: i.roundRupeeStrikes ? "integer" : "number" },
        { key: "type", label: "Put, Call Or Futures", kind: "text" },
        { key: "side", label: "Buy Or Sell", kind: "text" },
        { key: "quantity", label: "Quantity", kind: "number", digits: 4 },
        { key: "source", label: "Quantity Source", kind: "text" },
        { key: "bidOffer", label: "Bid Or Offer", kind: "text" },
      ],
      rows: positions.map((p, j) => {
        const unit = units?.units[j];
        const side = p.side || (unit == null || !(Math.abs(unit) > 1e-9) ? "" : unit < 0 ? "S" : "B");
        return {
          position: `Position ${j + 1}`,
          level: num(p.percent),
          points: Number.isFinite(start) && Number.isFinite(p.percent) ? rupeeStrike(start, p.percent, i.roundRupeeStrikes) : null,
          type: typeName(p.type),
          side: side === "B" ? "Buy" : side === "S" ? "Sell" : null,
          quantity: p.quantity !== null ? num(p.quantity) : unit != null ? num(Math.abs(unit)) : null,
          source: p.quantity !== null ? "Typed" : "From The Payoff",
          bidOffer: p.bidOffer === "O" ? "Offer" : p.bidOffer === "B" ? "Bid" : "Surface",
        };
      }),
    },
    {
      id: "inputs-payoff",
      title: "5 Payoff Terms",
      note: rows.length
        ? "Each row adds a slope over its range, as % of the start level, and the rows add up. Participation, Slope and Jump are % of the index's move: 100% is one for one. Pays is what a row adds, read out from the Start Level. A Spread and a Step spread their amount over the rupee width; a Slope's slope is exact."
        : "No payoff rows: the option positions are the product, each with its quantity typed.",
      columns: [
        { key: "row", label: "Row", kind: "text" },
        { key: "kind", label: "Kind", kind: "text" },
        { key: "from", label: "From % Or At %", kind: "number", digits: 4 },
        { key: "to", label: "To % Or Width %", kind: "number", digits: 4 },
        { key: "rate", label: "Participation, Slope Or Jump", kind: "percent", digits: 2 },
        { key: "pays", label: "Pays", kind: "percent", digits: 3 },
      ],
      rows: rows.map((r, j) => {
        const resolved = curve?.rows[j];
        return {
          row: `Row ${j + 1}`,
          kind: kindName[r.kind],
          from: num(r.kind === "step" ? r.level : r.lower),
          to: r.kind === "spread" ? num(r.upper) : r.kind === "slope" ? (r.upper == null ? null : num(r.upper)) : num(r.band),
          rate: r.kind === "spread" ? num(resolved?.kind === "spread" ? resolved.participation : (r.participation ?? NaN)) : r.kind === "slope" ? num(r.slope) : num(r.size),
          pays: resolved ? num(rowPays(resolved)) : null,
        };
      }),
    },
    kv("inputs-payoff-facts", "Payoff", [
      { label: "Payoff Anchor", value: i.payoffAnchor.kind === "plateau" ? "Return On The Top Plateau" : "Return At Start Level", kind: "text" },
      { label: "Anchor Return", value: num(i.payoffAnchor.value), kind: "percent" },
      { label: "Cash Part", value: digest.cash, kind: "percent" },
      { label: "Maximum Return", value: digest.max, kind: "percent" },
      { label: "Minimum Return", value: digest.min, kind: "percent" },
      { label: "Protection", value: digest.protection, kind: "percent" },
      { label: "Level Of A 100% Loss", value: digest.lossLevel, kind: "number" },
      { label: "Residual Futures", value: digest.residual, kind: "number" },
    ]),
    kv("inputs-rates", "6 Rates", [
      { label: "NBFC Rate", value: num(i.nbfcRate), kind: "percent" },
      { label: "Premium Growth Rate", value: num(i.premiumRate), kind: "percent" },
      { label: "Premium Growth Rate Source", value: i.premiumRateAuto ? "Auto: Forward Sell Rate Plus Spread" : "Typed", kind: "text" },
      { label: "Margin Growth Rate", value: num(i.marginGrowthRate), kind: "percent", digits: 3 },
    ]),
    kv("inputs-volatility", "7 Volatility", [
      { label: `${u} Daily Volatility`, value: num(i.dailyVol), kind: "percent", digits: 3 },
      { label: `${u} Annual Volatility`, value: num(annualVolFromDaily(i.dailyVol)), kind: "percent", digits: 3 },
      { label: "Volatility Source", value: volSourceCell(i, history), kind: "text" },
    ]),
    kv("inputs-desk", "8 Margin And Desk Terms", [
      { label: "Transaction Cost", value: num(i.transactionCost), kind: "percent" },
      { label: "Issuance Cost", value: num(i.issuanceCost), kind: "percent" },
      { label: "Margin Cost", value: i.marginRule === "asCost" ? NOT_USED : num(i.marginCost), kind: i.marginRule === "asCost" ? "text" : "percent" },
      { label: "Exposure Margin", value: num(i.exposureMargin), kind: "percent" },
      { label: "Futures Margin", value: num(i.futuresMargin), kind: "percent" },
      { label: "Exchange Forward Rate", value: num(i.exchangeForwardRate), kind: "percent" },
      { label: "Exchange Discount Rate", value: num(i.exchangeDiscountRate), kind: "percent" },
      { label: "Stressed Forward Rate", value: num(i.stressedForwardRate), kind: "percent" },
      { label: "Stressed Discount Rate", value: num(i.stressedDiscountRate), kind: "percent" },
      { label: "Shock Sigmas", value: num(i.stressSigmas), kind: "number" },
      { label: "Shock Days", value: num(i.stressDays), kind: "integer" },
      { label: "Volatility Multiplier", value: num(i.stressVolMultiplier), kind: "number" },
      { label: "Margin Rule", value: ruleName, kind: "text" },
      ...(i.marginRule === "deltaNotional" || i.marginRule === "fixedShare"
        ? [{ label: i.marginRule === "fixedShare" ? "Margin Share Of Notional" : "Margin Rate", value: num(i.marginRate), kind: "percent" as const }]
        : []),
      ...(i.marginRule === "asCost"
        ? [
            { label: "Funding Rate", value: num(i.marginFundingRate), kind: "percent" as const },
            { label: "Outstanding Ratio", value: num(i.marginOutstandingRatio), kind: "number" as const },
          ]
        : []),
      { label: "Forward Growth Rule", value: GROWTH_RULE_NAMES[i.forwardGrowthRule], kind: "text" },
      { label: "Rate Cap While Selling Forward", value: i.rateCapRule === "buyingCapPlus" ? "Buying Cap + 0.5%" : "Last Curve Point", kind: "text" },
    ]),
  ];
}

const MARGIN_RULE_NAMES: Record<DeskInputs["marginRule"], string> = {
  mtmZeroRow: "MTM 0% Row",
  deltaNotional: "Delta × Spot × Rate",
  fixedShare: "Fixed % Of Notional",
  asCost: "As A Cost",
};
const GROWTH_RULE_NAMES: Record<DeskInputs["forwardGrowthRule"], string> = {
  valuationMonth: "Valuation Month Fwd Sell Rate",
  perExpiry: "Per Expiry, As Day 1 O26",
  expiryRate: "Per Expiry Fwd Sell Rate",
};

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
  if (tab === "market-data") return marketDataSpecs({ ...ctx.market, surface: withReferencePrices(ctx.market.surface, ctx.inputs.referencePriceOverrides) }, ctx.inputs);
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
    ...inputsSpecs(draftOf(i), history),
  ];
}
