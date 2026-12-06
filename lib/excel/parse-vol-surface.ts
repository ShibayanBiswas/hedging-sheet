import * as XLSX from "xlsx";

import { formatDate, istTodayYmd } from "@/lib/engine/dates";
import type { BidOffer, DividendPoint, PricingParamPoint, PricingParams, RatePoint, Underlying, VolSurface } from "@/lib/engine/types";
import { DEEP_MONEYNESS, DEEP_STRIKE, DEFAULT_FWD_SELL_RATE, surfaceMonthLabel } from "@/lib/engine/vol-surface";

type Grid = (string | number | Date | null)[][];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function utcMidnightIso(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T00:00:00.000Z`;
}

/** Calendar date only; rounds SheetJS time-of-day artifacts to the Excel day. */
function excelDateToIso(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return utcMidnightIso(new Date(Math.round(v.getTime() / 86_400_000) * 86_400_000));
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    return utcMidnightIso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000));
  }
  if (typeof v === "string" && v.trim()) {
    const parsed = new Date(v);
    if (!Number.isNaN(parsed.getTime())) return utcMidnightIso(new Date(Math.round(parsed.getTime() / 86_400_000) * 86_400_000));
  }
  return null;
}

/** A single rate cell: 5.5 or 0.055 both mean 5.5 percent. A lone 1 is ambiguous, 1% or 100%, and read as 100%: warned of. */
function asFraction(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.abs(n) > 1 ? n / 100 : n;
}

/**
 * The unit of a whole column of rates, so one cell is never read on its own: in % when any value is above 1, as 5.5 for 5.5%,
 * else as fractions, as 0.055. A column of 6.5, 6.5 and 1 then reads 1 as 1%, not 100%.
 */
function columnScale(values: unknown[]): number {
  return values.some((v) => Math.abs(Number(v)) > 1) ? 100 : 1;
}

/** Warnings for the upload preview: rates above 20% or a lone 1, either of which is likely a unit read the wrong way. */
function rateWarnings(label: string, fractions: number[], lonely1: boolean): string[] {
  const out: string[] = [];
  const high = fractions.filter((f) => Math.abs(f) > 0.2);
  if (high.length) out.push(`${label}: ${high.length === 1 ? "a value" : `${high.length} values`} above 20%, such as ${(high[0]! * 100).toFixed(2)}%. Check the file's unit.`);
  if (lonely1) out.push(`${label}: a value of 1 is read as 100%. Type it as 1% or 0.01 if 1% is meant.`);
  return out;
}

/** Strike Change percents: 0.55, 55 and 150 all name a column. */
function asMoneyness(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n > 0.2 && n <= 2) return n;
  if (n >= 20 && n <= 200) return n / 100;
  return null;
}

function cellIsDate(v: unknown): boolean {
  if (v instanceof Date) return !Number.isNaN(v.getTime());
  if (typeof v === "number") return v > 20000 && v < 80000;
  if (typeof v === "string") return /\d{4}-\d{2}-\d{2}/.test(v) || /\d{1,2}[-/ ][A-Za-z]{3}/.test(v);
  return false;
}

function text(v: unknown): string {
  return String(v ?? "").trim().toLowerCase();
}

function sheetGrid(wb: XLSX.WorkBook, name: string): Grid {
  return XLSX.utils.sheet_to_json<(string | number | Date | null)[]>(wb.Sheets[name]!, { header: 1, defval: null, raw: true });
}

function findCol(row: unknown[], ...needles: string[]): number {
  return row.findIndex((cell) => {
    const h = text(cell);
    return h.length > 0 && needles.some((n) => h === n || h.includes(n));
  });
}

function positivePrice(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n >= 10 ? n : undefined;
}

/** A Strike Change header cell, not a sentence that mentions it. */
function isStrikeHeader(label: string): boolean {
  return label === "strike" || (label.startsWith("strike change") && label.length <= 24);
}

function gridLooksLikeVolSurface(grid: Grid): boolean {
  return grid.slice(0, 25).some((row) => {
    const labels = row.slice(0, 4).map(text);
    if (labels.some(isStrikeHeader)) return true;
    return row.filter((cell) => asMoneyness(cell) != null).length >= 3;
  });
}

export type ParsedSurfaceUpload = {
  surface: VolSurface;
  params: Partial<PricingParams>;
  /**
   * The 100% cell of a strike row no label names an index for, as a desk workbook's MarketData N2: the level the surface is
   * marked at, for the book's index. The sheet does not say which, and its words cannot be trusted to (a Nifty workbook made
   * from the Sensex one says Sensex throughout), so the upload decides by the level.
   */
  unlabelledReferencePrice?: number;
  /** Values the preview should point out: a rate above 20% or a lone 1 read as 100%, likely a unit read the wrong way. */
  warnings: string[];
};

/** Surface Parameters: key and value rows, a Date and Vol Bump table, or the native Pricing Params layout. */
function parseParameters(grid: Grid) {
  const warnings: string[] = [];
  let volBump = 0;
  let fwdSellRate: number | undefined;
  let referenceUnderlyingPrice: number | undefined;
  let referenceSensexPrice: number | undefined;
  let rateCapBuyingForward: number | undefined;
  let dividendBidOfferMultiplier: number | undefined;
  let bidOffer: BidOffer | undefined;
  const pricingParams: PricingParamPoint[] = [];

  let tableHeader = -1;
  let dateCol = -1;
  let bumpCol = -1;
  let fwdCol = -1;
  let incCol = -1;
  let fullCol = -1;
  let costCol = -1;

  for (let i = 0; i < grid.length; i++) {
    const row = grid[i]!;
    const a = text(row[0]);
    const b = row[1];
    if (a === "volatility bump" || a === "vol bump") volBump = asFraction(b, 0);
    if (a === "forward sell rate") {
      fwdSellRate = asFraction(b, DEFAULT_FWD_SELL_RATE);
      warnings.push(...rateWarnings("Forward Sell Rate", [fwdSellRate], Number(b) === 1));
    }
    if (a.includes("reference") && a.includes("sensex")) referenceSensexPrice = positivePrice(b);
    else if (a.includes("reference") && (a.includes("nifty") || a.includes("underlying"))) referenceUnderlyingPrice = positivePrice(b);
    if (a.includes("rate cap") && a.includes("buying")) {
      rateCapBuyingForward = asFraction(b, 0.068);
      warnings.push(...rateWarnings("Rate Cap Buying Forward", [rateCapBuyingForward], Number(b) === 1));
    }
    if (a.includes("dividend") && (a.includes("multiplier") || a.includes("factor"))) dividendBidOfferMultiplier = Number(b) || 1;
    if (a === "bid or offer") bidOffer = /^o/i.test(String(b ?? "")) ? "O" : "B";

    if (tableHeader < 0) {
      const fwd = findCol(row, "fwd sell", "forward sell rate");
      const date = findCol(row, "date", "dates", "month");
      const isKeyValue = fwd === 0;
      if (fwd > 0 || (date >= 0 && findCol(row, "vol bump", "volatility bump", "bid") > date && !isKeyValue)) {
        tableHeader = i;
        fwdCol = fwd;
        bumpCol = findCol(row, "bid", "vol bump", "volatility bump");
        incCol = findCol(row, "inc. margin", "incremental margin");
        fullCol = findCol(row, "full margin");
        costCol = findCol(row, "margin cost");
        const next = grid[i + 1] ?? [];
        dateCol = next.findIndex((cell, idx) => idx <= 3 && cellIsDate(cell));
        if (dateCol < 0) dateCol = date >= 0 ? date : 1;
      }
    }
  }

  if (tableHeader >= 0) {
    const rows: Array<{ iso: string; row: Grid[number] }> = [];
    for (let r = tableHeader + 1; r < grid.length; r++) {
      const row = grid[r]!;
      const iso = cellIsDate(row[dateCol]) ? excelDateToIso(row[dateCol]) : null;
      if (!iso) {
        if (rows.length) break;
        continue;
      }
      rows.push({ iso, row });
    }
    // One unit per column, read from the whole column.
    const scaleOf = (col: number) => (col >= 0 ? columnScale(rows.map((x) => x.row[col]).filter((v) => Number.isFinite(Number(v)))) : 1);
    const scale = { bump: scaleOf(bumpCol), fwd: scaleOf(fwdCol), inc: scaleOf(incCol), full: scaleOf(fullCol), cost: scaleOf(costCol) };
    const cell = (row: Grid[number], col: number, by: number, fallback: number) => {
      const n = Number(row[col]);
      return Number.isFinite(n) ? n / by : fallback;
    };
    for (const { iso, row } of rows) {
      pricingParams.push({
        date: iso,
        volBump: bumpCol >= 0 ? cell(row, bumpCol, scale.bump, 0) : volBump,
        fwdSellRate: fwdCol >= 0 ? cell(row, fwdCol, scale.fwd, fwdSellRate ?? DEFAULT_FWD_SELL_RATE) : (fwdSellRate ?? DEFAULT_FWD_SELL_RATE),
        ...(incCol >= 0 ? { incMargin: cell(row, incCol, scale.inc, 0) } : {}),
        ...(fullCol >= 0 ? { fullMargin: cell(row, fullCol, scale.full, 0) } : {}),
        ...(costCol >= 0 ? { marginCost: cell(row, costCol, scale.cost, 0) } : {}),
      });
    }
    if (fwdCol >= 0) warnings.push(...rateWarnings("Forward Sell Rates", pricingParams.map((x) => x.fwdSellRate), false));
  }
  return {
    warnings,
    pricingParams,
    volBump,
    fwdSellRate,
    referenceUnderlyingPrice,
    referenceSensexPrice,
    rateCapBuyingForward,
    dividendBidOfferMultiplier,
    bidOffer,
  };
}

/** Rate curve and implied dividends, from their own sheets or the native MarketData blocks. */
function parseCurveAndDividends(wb: XLSX.WorkBook): { rateCurve?: RatePoint[]; dividends?: DividendPoint[]; warnings: string[] } {
  const warnings: string[] = [];
  let rateCurve: RatePoint[] | undefined;
  let dividends: DividendPoint[] | undefined;
  for (const name of wb.SheetNames) {
    const grid = sheetGrid(wb, name);
    for (let i = 0; i < grid.length; i++) {
      const row = grid[i]!;
      const rateCol = findCol(row, "rate in percent", "rate (%pa)", "rate (% pa)", "rate %");
      const divCol = findCol(row, "implied dividend", "implied dividends");
      if (!rateCurve && rateCol > 0) {
        const tenorCol = row.findIndex((c, idx) => idx < rateCol && text(c).startsWith("tenor"));
        const linkCol = findCol(row, "linked");
        if (tenorCol >= 0) {
          const read: Array<{ years: number; rate: number; linked: boolean }> = [];
          for (let r = i + 1; r < grid.length; r++) {
            const years = Number(grid[r]?.[tenorCol]);
            const rate = Number(grid[r]?.[rateCol]);
            if (!Number.isFinite(years) || !Number.isFinite(rate)) {
              if (read.length) break;
              continue;
            }
            read.push({ years, rate, linked: linkCol >= 0 ? /^y/i.test(String(grid[r]?.[linkCol] ?? "")) : false });
          }
          // One unit for the column: in % when any rate is above 1, as 6.5, else fractions, as 0.065; never one cell on its own.
          const inPercent = columnScale(read.map((x) => x.rate)) === 100;
          const points: RatePoint[] = read.map((x) => ({ years: x.years, ratePercent: inPercent ? x.rate : x.rate * 100, linkedToPremiumRate: x.linked }));
          warnings.push(...rateWarnings("Rate Curve", points.map((x) => x.ratePercent / 100), !inPercent && read.some((x) => x.rate === 1)));
          const small = read.filter((x) => x.rate !== 0 && Math.abs(x.rate) < 1);
          if (inPercent && small.length) warnings.push(`Rate Curve: the column mixes % and fractions; ${small[0]!.rate} is read as ${small[0]!.rate}%. Check the file's unit.`);
          if (points.length) rateCurve = points;
        }
      }
      if (!dividends && divCol > 0) {
        // The nearest Date header to the left: the rate curve block has a Date header of its own further left.
        let dateCol = -1;
        row.forEach((c, idx) => {
          if (idx < divCol && text(c) === "date") dateCol = idx;
        });
        if (dateCol >= 0) {
          const points: DividendPoint[] = [];
          for (let r = i + 1; r < grid.length; r++) {
            const iso = excelDateToIso(grid[r]?.[dateCol]);
            const amount = Number(grid[r]?.[divCol]);
            if (!iso || !Number.isFinite(amount)) {
              if (points.length) break;
              continue;
            }
            points.push({ date: iso, amount });
          }
          if (points.length) dividends = points;
        }
      }
    }
  }
  return { rateCurve, dividends, warnings };
}

function volSheetRank(name: string): number {
  const n = name.toLowerCase();
  if (/market\s*data/.test(n)) return 3;
  if (/vol|surface/.test(n) && !/param/.test(n)) return 2;
  if (/param|calculator|master|pricer|summary/.test(n)) return 0;
  return 1;
}

export function parseVolSurfaceFile(buffer: ArrayBuffer, monthKey: string = istTodayYmd().slice(0, 7)): ParsedSurfaceUpload {
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const ranked = [...wb.SheetNames].sort((a, b) => volSheetRank(b) - volSheetRank(a));
  const surfaceName = ranked.find((name) => gridLooksLikeVolSurface(sheetGrid(wb, name))) ?? ranked[0];
  if (!surfaceName) throw new Error("The Excel file has no tabs.");
  const grid = sheetGrid(wb, surfaceName);

  let headerRow = -1;
  for (let i = 0; i < Math.min(grid.length, 40); i++) {
    const row = grid[i]!;
    if (row.slice(0, 4).map(text).some(isStrikeHeader)) {
      headerRow = i;
      break;
    }
    if (row.filter((cell) => asMoneyness(cell) != null).length >= 3) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) throw new Error("The Strike Change header row was not found on the Volatility Surface Sheet.");

  const headRow = grid[headerRow]!;
  const moneyness: number[] = [];
  let firstMoneyCol = -1;
  for (let c = 0; c < headRow.length; c++) {
    const raw = text(headRow[c]);
    if (raw === "deep" || isStrikeHeader(raw)) continue;
    const m = asMoneyness(headRow[c]);
    if (m == null) {
      if (firstMoneyCol >= 0 && moneyness.length) break;
      continue;
    }
    if (firstMoneyCol < 0) firstMoneyCol = c;
    moneyness.push(Math.round(m * 10000) / 10000);
  }
  if (!moneyness.length || firstMoneyCol < 1) throw new Error("No Strike Change % columns were found.");
  const deepCol = firstMoneyCol - 1;
  // A file with no Deep column has its expiry dates right before the first Strike Change %. Deep then reads the
  // column normalizeVolSurface copies into it: 55%, or the lowest when there is no 55%.
  let hasDeep = true;
  const at55 = moneyness.findIndex((m) => Math.abs(m - DEEP_MONEYNESS) < 1e-9);
  const deepFrom = at55 >= 0 ? at55 : moneyness.indexOf(Math.min(...moneyness));

  // Strike rows between the header and the first expiry, as a desk workbook's MarketData row 2 (N2 typed, the rest N2 × the
  // Strike Change): the 100% cell is the level the surface is marked at. A row labelled Nifty or Sensex is that index's.
  const strikeRowPrices: Partial<Record<Underlying, number>> = {};
  let unlabelledReferencePrice: number | undefined;
  const at100 = moneyness.findIndex((m) => Math.abs(m - 1) < 1e-9);
  const readStrikeRow = (row: Grid[number]) => {
    const price = at100 >= 0 ? positivePrice(row[firstMoneyCol + at100]) : undefined;
    if (!price) return;
    const strikes = moneyness.every((m, j) => {
      const cell = row[firstMoneyCol + j];
      return cell == null || cell === "" || (typeof cell === "number" && Math.abs(cell - price * m) <= 1e-6 * price);
    });
    if (!strikes) return;
    const label = row.slice(0, Math.max(deepCol, 1)).map(text).join(" ");
    const index: Underlying | null = /sensex/.test(label) ? "Sensex" : /nifty/.test(label) ? "Nifty" : null;
    if (index) strikeRowPrices[index] ??= price;
    else unlabelledReferencePrice ??= price;
  };

  let dataRow = headerRow + 1;
  while (dataRow < grid.length) {
    const probe = grid[dataRow]!;
    const labels = probe.slice(0, 4).map(text);
    const early = cellIsDate(probe[0]) || cellIsDate(probe[1]) || cellIsDate(probe[2]);
    const numeric = probe.slice(deepCol, deepCol + 1 + moneyness.length).filter((c) => typeof c === "number").length;
    if (labels.some((l) => l.includes("strike") || l.includes("expiry")) || (!early && numeric >= 3)) {
      readStrikeRow(probe);
      dataRow += 1;
      continue;
    }
    break;
  }

  const expiries: string[] = [];
  const volsPercent: number[][] = [];
  let dateCol = -1;
  for (let r = dataRow; r < grid.length; r++) {
    const row = grid[r]!;
    if (text(row[0]) === "date" || text(row[1]) === "date") break;
    if (dateCol < 0) {
      dateCol = row.findIndex((cell, idx) => idx <= 3 && idx < deepCol && cellIsDate(cell));
      if (dateCol < 0 && cellIsDate(row[deepCol])) {
        dateCol = deepCol;
        hasDeep = false;
      }
      if (dateCol < 0) {
        if (expiries.length) break;
        continue;
      }
    }
    const iso = cellIsDate(row[dateCol]) ? excelDateToIso(row[dateCol]) : null;
    if (!iso) {
      if (expiries.length) break;
      continue;
    }
    expiries.push(iso);
    const vols: number[] = [];
    for (let c = deepCol; c < deepCol + 1 + moneyness.length; c++) {
      const cell = row[c];
      const v = cell == null || cell === "" || cell instanceof Date ? Number.NaN : Number(cell);
      if (c > deepCol && !(v > 0)) {
        const strike = `${Math.round(moneyness[c - deepCol - 1] * 10000) / 100}%`;
        const seen = cell == null || cell === "" ? "empty" : `"${String(cell).slice(0, 40)}"`;
        throw new Error(`The volatility for ${formatDate(iso)} at the ${strike} strike is ${seen}; every volatility must be a number above 0.`);
      }
      vols.push(Number.isFinite(v) ? v : 0);
    }
    if (!hasDeep) vols[0] = vols[deepFrom + 1]!;
    volsPercent.push(vols);
  }
  if (!expiries.length) throw new Error("No expiry rows were found on the Volatility Surface Sheet.");

  const paramName =
    wb.SheetNames.find((n) => /param/i.test(n) && n !== surfaceName) ?? wb.SheetNames.find((n) => n !== surfaceName);
  const parsed = paramName ? parseParameters(sheetGrid(wb, paramName)) : null;
  const pricingParams = parsed?.pricingParams.length
    ? parsed.pricingParams
    : (() => {
        const [y, m] = monthKey.split("-").map(Number) as [number, number];
        const end = new Date(Date.UTC(y, m, 0));
        return [{ date: utcMidnightIso(end), volBump: parsed?.volBump ?? 0, fwdSellRate: parsed?.fwdSellRate ?? DEFAULT_FWD_SELL_RATE }];
      })();

  const extras = parseCurveAndDividends(wb);
  const params: Partial<PricingParams> = {};
  if (parsed?.fwdSellRate != null) params.forwardSellRate = parsed.fwdSellRate;
  if (parsed?.rateCapBuyingForward != null) params.rateCapBuyingForward = parsed.rateCapBuyingForward;
  if (parsed?.dividendBidOfferMultiplier != null) params.dividendBidOfferMultiplier = parsed.dividendBidOfferMultiplier;
  if (parsed?.bidOffer) params.bidOffer = parsed.bidOffer;
  if (extras.rateCurve) params.rateCurve = extras.rateCurve;
  if (extras.dividends) params.dividends = extras.dividends;

  return {
    surface: {
      monthKey,
      label: surfaceMonthLabel(monthKey),
      deepStrike: DEEP_STRIKE,
      moneyness,
      strikes: [DEEP_STRIKE, ...moneyness],
      expiries,
      volsPercent,
      pricingParams,
      // Surface Parameters' Reference Nifty and Sensex Price rows first, else a strike row's 100% cell.
      referenceUnderlyingPrice: parsed?.referenceUnderlyingPrice ?? strikeRowPrices.Nifty,
      referenceSensexPrice: parsed?.referenceSensexPrice ?? strikeRowPrices.Sensex,
    },
    params,
    ...(unlabelledReferencePrice ? { unlabelledReferencePrice } : {}),
    warnings: [...(parsed?.warnings ?? []), ...extras.warnings],
  };
}
