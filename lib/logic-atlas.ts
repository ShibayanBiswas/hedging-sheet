import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { EXPIRY_WEEKDAY, medianExpiryIndex, WEEKDAY_NAMES } from "@/lib/engine/schedule";
import { startLevel } from "@/lib/engine/structure";
import type { HedgingResult, MarketData, Underlying, VolSurface } from "@/lib/engine/types";
import { isReferencePrice, referencePriceForUnderlying, referencePriceSource, withReferencePrices } from "@/lib/engine/vol-surface";
import { fmtCrore, fmtNumber, fmtPercent } from "@/lib/format";
import { underlyingName, type DeskInputs } from "@/lib/inputs/draft";
import { payoffDigest } from "@/lib/inputs/positions";
import { VOLATILITY_SOURCE_LABEL, type VolatilitySource } from "@/lib/volatility-source";
import { marginHeadline, pricerHeadline, productHeadline, summaryHeadline, vegaHeadline, displayCell, type OutputTab, type TableSpec } from "@/lib/tables";

/** Input: typed or fetched. Calculation: derived from earlier stages. Check: tests a result. Output: what a result tab shows. */
export type StageKind = "Input" | "Calculation" | "Check" | "Output";

type AtlasValue = { label: string; value: string };

export type AtlasStage = {
  id: string;
  title: string;
  kind: StageKind;
  /** What the stage does with the inputs on screen, in plain words. */
  description: string;
  /** Stage ids this stage reads from. */
  uses: string[];
  /** Stage ids that read this stage, filled from every stage's uses. */
  feeds: string[];
  /** The rule in plain words. */
  rule: string;
  /** Key values from the last run, or null before one. */
  lastRun: AtlasValue[] | null;
};

export type AtlasInsight = { id: string; title: string; text: string };

export type AtlasOutput = { tab: OutputTab; title: string; href: string; values: AtlasValue[] };

/** Where the daily figure came from, NSE FOVOLT or the FOVOLT rule on the Yahoo closes, and that file's or close's date. */
export type VolHistory = { source?: VolatilitySource | null; fileDate: string | null };

/** How the Volatility stage says a figure that was not typed was found. */
function volSourceText(history: VolHistory): string {
  return history.source === "yahoo-closes"
    ? `calculated by the FOVOLT rule on the Yahoo closes to ${date(history.fileDate)}, as the NSE FOVOLT file could not be read.`
    : `fetched from the NSE FOVOLT file of ${date(history.fileDate)}.`;
}

const num = (v: number, digits = 2) => fmtNumber(v, digits);
const pct = (v: number, digits = 2) => fmtPercent(v, digits);
const crore = (v: number, digits = 2) => `${fmtCrore(v, digits)} Crore`.replace(/^- Crore$/, "-");
const date = (ymd: string | null | undefined) => formatDate(ymd && isValidYmd(ymd) ? ymd : null);
const span = (values: number[], show: (v: number) => string) => (values.length ? `${show(Math.min(...values))} To ${show(Math.max(...values))}` : "-");

/** The hedge strike rule as the Atlas states it. */
export function hedgeRuleText(u: Underlying | ""): string {
  if (u === "Nifty") return "Nifty: Spot Plus 150, Rounded Up To The Next 100";
  if (u === "Sensex") return "Sensex: Spot Times 1.006, Rounded Up To The Next 100";
  return "Spot Times 1.006 For Sensex Or Spot Plus 150 For Nifty, Rounded Up To The Next 100";
}

/** The expiry rule as the Atlas states it. */
export function expiryRuleText(u: Underlying | ""): string {
  return u ? `Last ${WEEKDAY_NAMES[EXPIRY_WEEKDAY[u]]} Of Each Month` : "Last Expiry Day Of Each Month";
}

/** The payoff in a sentence: the coupon and where it is reached, the protection, and the decay below it when there is one. */
function payoffWords(coupon: number, target: number, protection: number | null, leverage: number | null): string {
  const guard = protection != null && protection > 0 ? `, is protected down to -${pct(protection)}` : "";
  // The decay as a %, as Payoff Terms types a Slope: 160% loses 1.6% for each 1% the index falls.
  const decay = leverage != null ? `, and loses ${pct(leverage, 0)} of each further fall below it` : "";
  return `The client gets the ${pct(coupon)} coupon at or above a ${pct(target)} rise${guard}${decay}.`;
}

/**
 * The strike axis in words: each column is its Strike Change times the Reference Price, and where that price comes from: typed on
 * Market Data, the level the surface was marked at, or the Yahoo close on the 1st of its month when it carries none.
 */
function referenceWords(surface: VolSurface, i: DeskInputs): string {
  const u = i.underlying;
  if (!u) return "";
  const typed = isReferencePrice(i.referencePriceOverrides?.[u]);
  const level = referencePriceForUnderlying(withReferencePrices(surface, i.referencePriceOverrides), u);
  if (!(level > 0)) return `, each its Strike Change times the ${u} spot, as there is no Reference ${u} Price`;
  const source = referencePriceSource(surface, u);
  const from = typed
    ? "typed on Market Data"
    : source === "surface"
      ? "the level the surface was marked at"
      : "the Yahoo close on or before the 1st of the surface's month, as the surface carries none";
  return `, each its Strike Change times the Reference ${u} Price of ${num(level)}, ${from}`;
}

/** Every stage of the pipeline, in the order the simulation runs them. */
export function atlasStages(i: DeskInputs, run: { result: HedgingResult; market: MarketData } | null, opts: { market: MarketData; history?: VolHistory | null }): AtlasStage[] {
  const u = underlyingName(i);
  const r = run?.result ?? null;
  const n = Number.isInteger(i.expiryCount) ? i.expiryCount : 0;
  const dates = i.expiryDates.slice(0, n).filter((d) => isValidYmd(d));
  const hedgeIndex = i.hedgeExpiryIndex ?? medianExpiryIndex(n);
  const book = i.positions;
  const levels = book.map((p) => p.percent).filter(Number.isFinite);
  const has = levels.length > 0;
  const start = Number.isFinite(i.spot) && Number.isFinite(i.startLevelUplift) ? startLevel(i) : NaN;
  const count = (pick: (p: (typeof book)[number]) => boolean) => book.filter(pick).length;
  const calls = count((p) => p.type === "C");
  const puts = count((p) => p.type === "P");
  const futures = count((p) => p.type === "F");
  const s = opts.market.surface;
  const legs = r?.pricer.legs ?? [];
  const last = <T>(build: (res: HedgingResult) => T): T | null => (r ? build(r) : null);
  // With no payoff rows the positions are the product: no coupon, spreads, protection or decay.
  const custom = i.payoffRows.length === 0;
  const digest = payoffDigest(i);
  // The goal seek's target: the cash part once the positions are in, else the typed Coupon.
  const target = digest.cash ?? i.coupon;
  const kinds = `${calls} call and ${puts} put${futures ? `, ${futures} futures` : ""}`;

  const stages: Array<Omit<AtlasStage, "feeds">> = [
    {
      id: "inputs",
      title: "Inputs",
      kind: "Input",
      description: custom
        ? `${u} custom option book of ${num(i.notionalCr)} Crore valued on ${date(i.valuationDate)}: ${book.length} ${book.length === 1 ? "position" : "positions"}, tenor ${num(i.tenorDays, 0)} days, NBFC rate ${pct(i.nbfcRate)} and premium growth rate ${pct(i.premiumRate)}.`
        : `${u} ${i.productName.trim() || "product"} of ${num(i.notionalCr)} Crore valued on ${date(i.valuationDate)}: coupon ${pct(target)}, tenor ${num(i.tenorDays, 0)} days, NBFC rate ${pct(i.nbfcRate)} and premium growth rate ${pct(i.premiumRate)}.`,
      uses: [],
      rule: "Every Value Typed Or Defaulted On The Inputs Tab, Checked Against Its Allowed Range",
      lastRun: last((res) => [
        res.structure.payoff.bookOnly ? { label: "Book", value: "Custom Option Book" } : { label: "Coupon", value: pct(res.pricer.header.coupon) },
        { label: "Notional In Crore", value: num(res.inputs.notionalCr) },
        { label: "Tenor In Days", value: num(res.inputs.tenorDays, 0) },
      ]),
    },
    {
      id: "live-close",
      title: "Live Close",
      kind: "Input",
      description: `The ${u} close of ${num(i.spot)} on ${date(i.valuationDate)} sets the start level of ${num(start, 0)}.`,
      uses: ["inputs"],
      rule: `Start Level: Spot Times ${num(1 + i.startLevelUplift, 3)}, Rounded ${i.startLevelDirection === "down" ? "Down" : "Up"} To The Next ${num(i.startLevelRounding, 0)}${
        Number.isFinite(i.startLevelOffset) && i.startLevelOffset !== 0 ? `, Plus ${num(i.startLevelOffset, 0)} Points ${i.startLevelOffsetBefore ? "Before" : "After"} Rounding` : ""
      }`,
      lastRun: last((res) => [
        { label: `${res.underlyingLabel} Spot`, value: num(res.inputs.spot) },
        { label: "Start Level", value: num(res.structure.startLevel, 0) },
      ]),
    },
    {
      id: "expiries",
      title: "Expiries",
      kind: "Calculation",
      description: `${n || "-"} observation expiries from ${date(dates[0])} to ${date(dates.at(-1))}; the hedge option expires on ${date(dates[hedgeIndex])}.`,
      uses: ["inputs"],
      rule: expiryRuleText(i.underlying),
      lastRun: last((res) => [
        { label: "Expiries", value: num(res.schedule.expiries.length, 0) },
        { label: "First", value: date(res.schedule.expiries[0]) },
        { label: "Last", value: date(res.schedule.expiries.at(-1)) },
        { label: "Hedge Option Expiry", value: date(res.schedule.hedgeExpiry) },
      ]),
    },
    {
      id: "strikes",
      title: "Option Positions",
      kind: "Calculation",
      description: custom
        ? has
          ? `${book.length} custom option book ${book.length === 1 ? "position" : "positions"}, from ${num(Math.max(...levels))}% down to ${num(Math.min(...levels))}% of the start level: ${kinds}, ${count((p) => p.side === "B")} bought and ${count((p) => p.side === "S")} sold.`
          : "No positions until one is added."
        : has
          ? `${book.length} ${book.length === 1 ? "position" : "positions"} for ${i.payoffRows.length} payoff ${i.payoffRows.length === 1 ? "row" : "rows"}, from ${num(Math.max(...levels))}% down to ${num(Math.min(...levels))}% of the start level: ${kinds}.`
          : "No positions until one is added, or Positions From Payoff is pressed.",
      uses: ["inputs", "live-close"],
      rule: custom
        ? "Strike In Points: Start Level Times Strike %, Rounded; Units: Each Position's Typed Quantity, Negative Where Sold"
        : "Strike In Points: Start Level Times Strike %, Rounded; Units: The Change In The Payoff's Slope Across The Strike",
      lastRun: last((res) => [
        { label: "Strikes", value: num(res.structure.strikes.length, 0) },
        { label: "Highest In Points", value: num(Math.max(...res.structure.strikes.map((x) => x.strike)), 0) },
        { label: "Lowest In Points", value: num(Math.min(...res.structure.strikes.map((x) => x.strike)), 0) },
      ]),
    },
    {
      id: "volatility",
      title: "Volatility",
      kind: "Input",
      description: `${u} daily volatility of ${pct(i.dailyVol, 3)}, annual ${pct(annualVolFromDaily(i.dailyVol), 3)}, ${
        i.dailyVolSource === "calculated" && opts.history?.fileDate
          ? volSourceText(opts.history)
          : Number.isFinite(i.dailyVol)
            ? "as edited on the Inputs tab."
            : "not yet set."
      }`,
      uses: ["inputs"],
      rule: "Annual Volatility: Daily Times The Square Root Of 365",
      lastRun: last((res) => [
        { label: "Daily", value: pct(res.inputs.dailyVol, 3) },
        { label: "Annual", value: pct(res.summary.annualVol, 3) },
      ]),
    },
    {
      id: "surface",
      title: "Surface Lookup",
      kind: "Calculation",
      description: `${s.label.replace(" Volatility Surface", "")} surface with ${s.expiries.length} expiry rows and ${s.moneyness.length} strike columns${referenceWords(s, i)}; expiries after ${date(s.expiries.at(-1)?.slice(0, 10))} read the last row.`,
      uses: ["expiries", "strikes"],
      rule: "Volatility Between The Two Nearest Expiries And The Two Nearest Strike Columns; Deep Reads The 55% Column",
      lastRun: last((res) => [{ label: "Leg Volatility", value: span(res.pricer.legs.map((l) => l.volatility), (v) => pct(v)) }]),
    },
    {
      id: "forwards",
      title: "Forwards",
      kind: "Calculation",
      description: `Each leg's forward grows the ${u} spot at the curve rate for its tenor, less the dividends paid before its expiry, in index points as the list holds them; the premium grows at ${pct(i.premiumRate)}${i.premiumRateAuto ? ", this month's forward sell rate plus the spread" : ""}.`,
      uses: ["live-close", "expiries"],
      rule: "Forward: Spot Grown To Expiry At The Curve Rate, Less Dividends",
      lastRun: last((res) => [{ label: "Forward", value: span(res.pricer.legs.map((l) => l.forward), (v) => num(v, 0)) }]),
    },
    {
      id: "option-pricing",
      title: "Option Pricing",
      kind: "Calculation",
      description: custom
        ? `${book.length && n ? book.length * n : "-"} legs: ${book.length || "-"} book positions times ${n || "-"} expiries, each priced on its forward with the surface volatility; a call is priced as a call, with no futures leg.`
        : `${has && n ? book.length * n : "-"} legs: ${has ? book.length : "-"} positions times ${n || "-"} expiries, each priced on its forward with the surface volatility.`,
      uses: ["strikes", "surface", "forwards", "volatility"],
      rule: custom ? "Black Price On The Forward, Discounted, For The Leg's Own Put Or Call; Each Greek By Bumping Its Input" : "Black Price On The Forward, Discounted; Each Greek By Bumping Its Input",
      lastRun: last((res) => [
        { label: "Legs", value: num(legs.length, 0) },
        { label: "Premium In Crore", value: crore(res.summary.totalPremiumCr) },
      ]),
    },
    {
      id: "goal-seek",
      title: "Goal Seek Inbuilt",
      kind: "Check",
      description: custom
        ? "Finds the Inbuilt that makes the pots return the notional at maturity; the legs pay the book's own payoff on top."
        : `Finds the Inbuilt that makes the achieved coupon equal the target coupon of ${pct(target)}.`,
      uses: ["option-pricing", "inputs"],
      rule: custom ? "The Pots Return The Notional Within One Billionth" : "Achieved Coupon Equals The Target Coupon Within One Billionth",
      lastRun: last((res) => [
        { label: "Inbuilt", value: pct(res.summary.actualInbuilt, 3) },
        ...(res.structure.payoff.bookOnly ? [] : [{ label: "Achieved Coupon", value: pct(res.pricer.header.achievedCoupon) }]),
        { label: "Iterations", value: num(res.diagnostics.solverIterations, 0) },
      ]),
    },
    {
      id: "pots",
      title: "Pots",
      kind: "Calculation",
      description: `${num(i.notionalCr)} Crore split into the NBFC pot at ${pct(i.nbfcRate)}, the option premium growing at ${pct(i.premiumRate)} and the margin growing at ${pct(i.marginGrowthRate, 3)}.`,
      uses: ["goal-seek", "inputs"],
      rule: "NBFC Pot Plus Option Premium Plus Costs Equals The Notional",
      lastRun: last((res) => [
        { label: "NBFC In Crore", value: crore(res.productDescription.nbfcCr) },
        { label: "Premium In Crore", value: crore(res.productDescription.premiumCr) },
        { label: "Maturity In Crore", value: crore(res.productDescription.maturityCr) },
      ]),
    },
    {
      id: "vega-hedge",
      title: "Day 1 Vega Hedge",
      kind: "Calculation",
      description: `Sells ${u} options at ${num(i.hedgeStrike, 0)} expiring ${date(dates[hedgeIndex])} so their vega cancels the book's vega${i.hedgeStrikeAuto ? "" : "; the hedge strike is typed"}.`,
      uses: ["option-pricing", "live-close", "expiries"],
      rule: i.hedgeStrikeAuto ? hedgeRuleText(i.underlying) : `Typed Hedge Strike: ${num(i.hedgeStrike, 0)}`,
      lastRun: last((res) => [
        { label: "Hedge Strike", value: num(res.summary.hedgeStrike, 0) },
        { label: "Hedge Quantity", value: num(res.dayOneVegaHedge.quantity) },
        { label: "Fair Volatility", value: pct(res.dayOneVegaHedge.fair.find((h) => h.move === 0)!.volatility) },
      ]),
    },
    {
      id: "margin",
      title: "Mark To Market And Margin",
      kind: "Output",
      description: `Shocks the ${u} from -50% to +20%; at each level the residual futures, the mark to market and the margin, at a futures margin of ${pct(i.futuresMargin)}.`,
      uses: ["vega-hedge", "pots", "option-pricing"],
      rule: "Total Requirement: Futures Margin Plus Mark To Market Plus Options Margin",
      lastRun: last((res) => [
        { label: "Peak Requirement In Crore", value: crore(res.markToMarket.worstCase.totalRequirementCr, 3) },
        { label: "At A Move Of", value: pct(res.markToMarket.worstCase.move, 0) },
      ]),
    },
    {
      id: "payoff",
      title: "Payoff",
      kind: "Output",
      description: custom
        ? "The client gets the book's own payoff: each leg's units times its put or call payoff at expiry, summed, on top of the notional the pots return."
        : digest.kinks.length
          ? payoffWords(digest.reach ?? target, digest.kinks[0]!.level / 100 - 1, digest.protection, digest.leverage)
          : "The payoff needs its rows.",
      uses: ["inputs", "strikes", "goal-seek"],
      rule: custom
        ? "Book Payoff: Each Leg's Units Times Its Payoff At Expiry, Summed; No Coupon, Protection Or Decay"
        : "Coupon At Or Above The Target; Protection Down To The Protection Level; Decay Below It",
      lastRun: last((res) => {
        const zero = res.productDescription.payoff.find((p) => Math.abs(p.performance) < 1e-9);
        if (res.structure.payoff.bookOnly) {
          const returns = res.productDescription.payoff.map((p) => p.clientReturn);
          return [
            { label: "Return At 0%", value: pct(zero!.clientReturn) },
            { label: "Lowest Return Shown", value: pct(Math.min(...returns)) },
            { label: "Highest Return Shown", value: pct(Math.max(...returns)) },
          ];
        }
        return [
          { label: "Return At 0%", value: pct(zero!.clientReturn) },
          { label: "Internal Rate Of Return", value: pct(res.productDescription.irr) },
        ];
      }),
    },
  ];

  return stages.map((st) => ({ ...st, feeds: stages.filter((x) => x.uses.includes(st.id)).map((x) => x.id) }));
}

/** Cards that explain the last run, from its values only. Empty before a run. */
export function atlasInsights(run: { result: HedgingResult; market: MarketData } | null, history?: VolHistory | null): AtlasInsight[] {
  if (!run) return [];
  const r = run.result;
  const u = r.underlyingLabel;
  const s = r.summary;
  const out: AtlasInsight[] = [];

  out.push({
    id: "inbuilt",
    title: "What Drives The Inbuilt",
    text: r.structure.payoff.bookOnly
      ? `The Inbuilt of ${pct(s.actualInbuilt, 3)} is what is left once the ${crore(r.productDescription.nbfcCr)} NBFC pot and the option book worth ${crore(s.totalPremiumCr)} return the notional; the custom option book pays its own payoff on top.`
      : `The Inbuilt of ${pct(s.actualInbuilt, 3)} buys an option book worth ${crore(s.totalPremiumCr)}, which has to pay the ${pct(r.pricer.header.coupon)} coupon on top of the ${crore(r.productDescription.nbfcCr)} NBFC pot.`,
  });

  const legs = [...s.legs].sort((a, b) => Math.abs(b.premiumCr) - Math.abs(a.premiumCr));
  const top = legs[0];
  if (top) {
    const share = Math.abs(top.premiumCr) / legs.reduce((a, l) => a + Math.abs(l.premiumCr), 0);
    out.push({
      id: "top-strike",
      title: "The Strike With The Most Premium",
      text: `The ${num(top.strikePercent)}% ${top.optionType === "C" ? "call" : top.optionType === "F" ? "futures" : "put"} at ${num(top.strike, 0)}, ${top.side === "B" ? "bought" : "sold"}, carries ${crore(top.premiumCr)}: ${pct(share)} of the gross premium.`,
    });
  }

  out.push({
    id: "hedge-strike",
    title: "Hedge Strike Against Spot",
    text: `The hedge strike of ${num(s.hedgeStrike, 0)} sits ${pct(s.hedgeStrike / r.inputs.spot - 1)} above the ${u} spot of ${num(r.inputs.spot)}.`,
  });

  const fair = r.dayOneVegaHedge.fair.find((h) => h.move === 0)!.volatility;
  out.push({
    id: "volatility",
    title: "Volatility Against The Saved Surface",
    text: `${r.inputs.dailyVolSource === "calculated" ? `${VOLATILITY_SOURCE_LABEL[history?.source ?? "nse-fovolt"]} gives` : "The typed daily volatility gives"} an annual volatility of ${pct(s.annualVol)}; the saved ${run.market.surface.label.replace(" Volatility Surface", "")} surface gives ${pct(fair)} at the hedge strike, ${pct(fair - s.annualVol)} ${fair >= s.annualVol ? "above" : "below"} it.`,
  });

  const worst = r.markToMarket.worstCase;
  out.push({
    id: "margin-peak",
    title: "Margin Peak",
    text: `The worst margin requirement on the stress grid is ${crore(worst.totalRequirementCr, 3)}, at a ${pct(worst.move, 0)} move in the ${u}, against ${crore(r.markToMarket.zeroRow.totalRequirementCr, 3)} with no move.`,
  });

  return out;
}

const OUTPUT_TABS: Array<{ tab: OutputTab; title: string; href: string; head: (r: HedgingResult) => TableSpec; take: number }> = [
  { tab: "summary", title: "Summary Sheet", href: "/summary", head: summaryHeadline, take: 4 },
  { tab: "pricer", title: "Pricer", href: "/pricer", head: pricerHeadline, take: 4 },
  { tab: "product", title: "Product Description", href: "/product", head: productHeadline, take: 4 },
  { tab: "vega-hedge", title: "Day 1 Vega Hedge", href: "/vega-hedge", head: vegaHeadline, take: 4 },
  { tab: "margin", title: "Mark To Market", href: "/margin", head: marginHeadline, take: 4 },
];

/** One card per result tab with its headline numbers, or dashes before a run. */
export function atlasOutputs(r: HedgingResult | null): AtlasOutput[] {
  return OUTPUT_TABS.map(({ tab, title, href, head, take }) => {
    if (!r) return { tab, title, href, values: [] };
    const spec = head(r);
    const row = spec.rows[0]!;
    return {
      tab,
      title,
      href,
      values: spec.columns.slice(0, take).map((c) => ({ label: c.label, value: displayCell(row[c.key] ?? null, c.kind, Math.min(c.digits ?? 2, 3)).text })),
    };
  });
}
