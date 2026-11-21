/**
 * The daily volatility of each underlying on or before an India date, from NSE's FOVOLT file: the daily F&O volatility
 * NSE Clearing publishes each evening. One file a trading day, on the archive host, which serves a server with no
 * browser session or cookies. Its rows cover BSE's index derivatives too, so it carries a SENSEX row beside the NIFTY
 * row. BSE publishes no such file for the Sensex: its Equity Volatility Value file covers listed scrips only.
 *
 * A row's Current Day Underlying Daily Volatility (column E) is the daily figure and its Underlying Annualised Volatility
 * (column F) is E × √365, the app's own rule, both as fractions: 0.0086 is 0.86% a day.
 *
 * The file is read for the date and, failing that, for each day before it over weekends and holidays, up to ten days.
 */
import { CACHE_TAGS, cachedRead } from "@/lib/cache";
import { addDays, deskNow, formatDate, isValidYmd, istTodayYmd } from "@/lib/engine/dates";
import type { Underlying } from "@/lib/engine/types";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { volatilityFetch } from "@/lib/test/mocks/volatility";

export type MarketVolatility = {
  underlying: Underlying;
  /** A fraction: 0.0086 is 0.86% a day. */
  dailyVol: number;
  /** Daily × √365, a fraction. */
  annualVol: number;
  /** The India date of the file. */
  fileDate: string;
  source: "nse-fovolt";
};

export type VolatilityAnswer = MarketVolatility | { error: string };

/** How far back from the date a file is looked for. */
export const MAX_WALK_BACK_DAYS = 10;

/** Each underlying's symbol in the file. */
export const FOVOLT_SYMBOL = { Nifty: "NIFTY", Sensex: "SENSEX" } as const satisfies Record<Underlying, string>;

/** NSE Clearing's archive: one file per trading day, named for its date. */
export function fovoltUrl(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `https://nsearchives.nseindia.com/archives/nsccl/volt/FOVOLT_${d}${m}${y}.csv`;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** A FOVOLT row date, dd-Mon-yy such as 20-Nov-26, as YYYY-MM-DD. */
function fovoltYmd(text: string): string | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(text.trim());
  const month = m ? MONTHS[m[2]!.toLowerCase()] : undefined;
  if (!m || !month) return null;
  const ymd = `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${month}-${m[1]!.padStart(2, "0")}`;
  return isValidYmd(ymd) ? ymd : null;
}

export type FovoltRow = { fileDate: string; dailyVol: number; annualVol: number };

/**
 * One symbol's row of a FOVOLT file, its columns found by their header text. FOVOLT writes fractions; an annual figure
 * over 1.5, which no index reaches as a fraction, means the file was written in percent, and both are divided by 100.
 * A row whose annual figure is not its daily times √365 was misread, and gives null.
 */
export function parseFovolt(csv: string, symbol: string): FovoltRow | null {
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/).filter((line) => line.trim());
  const header = (lines[0] ?? "").split(",").map((h) => h.trim());
  const column = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));
  const at = { date: column(/^Date$/i), symbol: column(/^Symbol$/i), daily: column(/^Current Day Underlying Daily Volatility/i), annual: column(/^Underlying Annualised Volatility/i) };
  if (Object.values(at).some((i) => i < 0)) return null;
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map((c) => c.trim());
    if (cells[at.symbol]?.toUpperCase() !== symbol) continue;
    const fileDate = fovoltYmd(cells[at.date] ?? "");
    const scale = Number(cells[at.annual]) > 1.5 ? 100 : 1;
    const dailyVol = Number(cells[at.daily]) / scale;
    const annualVol = Number(cells[at.annual]) / scale;
    if (!fileDate || !(dailyVol > 0) || !(annualVol > 0)) return null;
    if (Math.abs(annualVolFromDaily(dailyVol) / annualVol - 1) > 1e-3) return null;
    return { fileDate, dailyVol, annualVol };
  }
  return null;
}

const USER_AGENT = "Mozilla/5.0 Hedging-Sheet/1.0";

/** Both underlyings' rows of the latest file on or before the date, so one walk serves Nifty and Sensex. Throws the reason it could not be read. */
async function readFovoltRows(onOrBefore: string): Promise<Partial<Record<Underlying, FovoltRow>>> {
  for (let back = 0; back <= MAX_WALK_BACK_DAYS; back++) {
    let res: Response;
    try {
      res = await volatilityFetch(fovoltUrl(addDays(onOrBefore, -back)), { headers: { "User-Agent": USER_AGENT, Accept: "text/csv,*/*" }, cache: "no-store" });
    } catch {
      // A host that does not answer is down for every day, so the walk stops here.
      throw new Error("NSE FOVOLT Could Not Be Reached");
    }
    // The archive answers 404 for a day with no file: a weekend, a holiday, or today before the evening's file.
    if (res.status === 404) {
      // The page is a few kilobytes; reading it frees the connection for the next day's request.
      await res.text().catch(() => "");
      continue;
    }
    if (!res.ok) throw new Error(`NSE FOVOLT Answered ${res.status}`);
    const csv = await res.text();
    const rows: Partial<Record<Underlying, FovoltRow>> = {};
    for (const u of Object.keys(FOVOLT_SYMBOL) as Underlying[]) {
      const row = parseFovolt(csv, FOVOLT_SYMBOL[u]);
      if (row) rows[u] = row;
    }
    if (!Object.keys(rows).length) throw new Error("NSE FOVOLT Had No Readable NIFTY Or SENSEX Row");
    return rows;
  }
  throw new Error(`No NSE FOVOLT File In The ${MAX_WALK_BACK_DAYS} Days To ${formatDate(onOrBefore)}`);
}

/** A past day's file never changes, so it is kept a day. Today's is read again every half hour, until the evening's file lands. */
const readPast = cachedRead(readFovoltRows, ["nse-fovolt"], [CACHE_TAGS.volatility], 24 * 60 * 60);
const readToday = cachedRead(readFovoltRows, ["nse-fovolt-today"], [CACHE_TAGS.volatility], 30 * 60);

/**
 * The underlying's daily volatility from the latest NSE FOVOLT file on or before the date: today when the date is
 * missing or later. A failure is not cached, so the next read tries again.
 */
export async function fetchMarketVolatility(underlying: Underlying, onOrBefore?: string | null): Promise<VolatilityAnswer> {
  const today = istTodayYmd(deskNow());
  const date = onOrBefore && isValidYmd(onOrBefore) && onOrBefore < today ? onOrBefore : today;
  try {
    const row = (await (date < today ? readPast : readToday)(date))[underlying];
    if (!row) return { error: `NSE FOVOLT Had No Readable ${FOVOLT_SYMBOL[underlying]} Row` };
    return { underlying, ...row, source: "nse-fovolt" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "The Volatility Could Not Be Fetched" };
  }
}
