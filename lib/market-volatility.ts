/**
 * The daily volatility of each underlying on or before an India date, from NSE's FOVOLT file: the daily F&O volatility
 * NSE Clearing publishes after each close. One file a trading day, on the archive host, which serves a server with no
 * browser session or cookies. Its rows cover BSE's index derivatives too, so it carries a SENSEX row beside the NIFTY
 * row. BSE publishes no such file for the Sensex: its Equity Volatility Value file covers listed scrips only.
 *
 * A row's Current Day Underlying Daily Volatility (column E) is the daily figure and its Underlying Annualised Volatility
 * (column F) is E × √365, the app's own rule, both as fractions: 0.0086 is 0.86% a day.
 *
 * The file is read for the date and, failing that, for each day before it over weekends and holidays, up to ten days.
 *
 * When the file cannot be read, NSE not answering, refusing, sending something that is not the file or having none in
 * those ten days, the figure is FOVOLT's own rule run here on the Yahoo closes, labelled as such: σ²ₜ = 0.995 σ²ₜ₋₁ +
 * 0.005 rₜ², rₜ = ln(closeₜ / closeₜ₋₁). NSE does not publish how it seeds the rule, so it starts from the sample
 * variance of the first year of returns and runs over the next four, by when the seed weighs under 1%. On the closes to
 * 19 and 20-Nov-2026 it lands 0.0014 percentage points under NSE's file for both NIFTY and SENSEX.
 */
import { CACHE_TAGS, cachedRead } from "@/lib/cache";
import { addDays, deskNow, formatDate, isValidYmd, istTodayYmd } from "@/lib/engine/dates";
import type { Underlying } from "@/lib/engine/types";
import { annualVolFromDaily } from "@/lib/engine/volatility";
import { fetchSessionCloses } from "@/lib/market-data";
import { volatilityFetch } from "@/lib/test/mocks/volatility";
import type { VolatilitySource } from "@/lib/volatility-source";

type MarketVolatility = {
  underlying: Underlying;
  /** A fraction: 0.0086 is 0.86% a day. */
  dailyVol: number;
  /** Daily × √365, a fraction. */
  annualVol: number;
  /** The India date of the file, or of the last close the rule read. */
  fileDate: string;
  source: VolatilitySource;
  /** With the Yahoo rule: why the NSE file could not be read. */
  nseError?: string;
};

export type VolatilityAnswer = MarketVolatility | { error: string };

/** How far back from the date a file is looked for. */
export const MAX_WALK_BACK_DAYS = 10;

/** Each underlying's symbol in the file. */
const FOVOLT_SYMBOL = { Nifty: "NIFTY", Sensex: "SENSEX" } as const satisfies Record<Underlying, string>;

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
    // The archive answers 404 for a day with no file: a weekend, a holiday, or today before its file is out.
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

/** A past day's file never changes, so it is kept a day. Today's is read again every half hour, until the day's file lands. */
const readPast = cachedRead(readFovoltRows, ["nse-fovolt"], [CACHE_TAGS.volatility], 24 * 60 * 60);
const readToday = cachedRead(readFovoltRows, ["nse-fovolt-today"], [CACHE_TAGS.volatility], 30 * 60);

/** FOVOLT's weight on the previous day's variance. */
export const FOVOLT_LAMBDA = 0.995;
/** A year of sessions: their returns' sample variance seeds the rule. */
export const SEED_RETURNS = 250;
/** Two years of sessions at least after the seed, so it weighs under 9%; five years of closes leave it under 1%. */
const MIN_RULE_RETURNS = 500;
/** Five years of closes: a year to seed the rule and four to run it. */
const RULE_LOOKBACK_DAYS = 5 * 366;

/**
 * FOVOLT's rule over closes, oldest first: seeded with the sample variance of the first year of log returns, then
 * σ² = 0.995 σ²prev + 0.005 r² for each later return. Null with less than three years of returns.
 */
export function fovoltRuleVol(closes: number[]): number | null {
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) returns.push(Math.log(closes[i]! / closes[i - 1]!));
  if (returns.length < SEED_RETURNS + MIN_RULE_RETURNS) return null;
  const seed = returns.slice(0, SEED_RETURNS);
  const mean = seed.reduce((sum, r) => sum + r, 0) / seed.length;
  let variance = seed.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (seed.length - 1);
  for (const r of returns.slice(SEED_RETURNS)) variance = FOVOLT_LAMBDA * variance + (1 - FOVOLT_LAMBDA) * r * r;
  return Math.sqrt(variance);
}

/** FOVOLT's rule on the Yahoo closes to the last completed session on or before the date. Throws the reason it could not run. */
async function readYahooRule(underlying: Underlying, onOrBefore: string): Promise<MarketVolatility> {
  const closes = await fetchSessionCloses(underlying, addDays(onOrBefore, -RULE_LOOKBACK_DAYS), onOrBefore, deskNow());
  const last = closes.at(-1);
  if (!last) throw new Error(`The ${underlying} Closes Could Not Be Fetched`);
  if (last.ymd < addDays(onOrBefore, -MAX_WALK_BACK_DAYS)) throw new Error(`No ${underlying} Close In The ${MAX_WALK_BACK_DAYS} Days To ${formatDate(onOrBefore)}`);
  const dailyVol = fovoltRuleVol(closes.map((c) => c.close));
  if (dailyVol == null) throw new Error(`Too Few ${underlying} Closes For The FOVOLT Rule`);
  return { underlying, dailyVol, annualVol: annualVolFromDaily(dailyVol), fileDate: last.ymd, source: "yahoo-closes" };
}

const reason = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/**
 * The underlying's daily volatility on or before the date, today when the date is missing or later: the latest NSE
 * FOVOLT file, or FOVOLT's rule on the Yahoo closes when the file cannot be read. When both fail, both reasons. A failure
 * is not cached, so the next read tries NSE again.
 */
export async function fetchMarketVolatility(underlying: Underlying, onOrBefore?: string | null): Promise<VolatilityAnswer> {
  const today = istTodayYmd(deskNow());
  const date = onOrBefore && isValidYmd(onOrBefore) && onOrBefore < today ? onOrBefore : today;
  let nseError: string;
  try {
    const row = (await (date < today ? readPast : readToday)(date))[underlying];
    if (row) return { underlying, ...row, source: "nse-fovolt" };
    nseError = `NSE FOVOLT Had No Readable ${FOVOLT_SYMBOL[underlying]} Row`;
  } catch (err) {
    nseError = reason(err, "NSE FOVOLT Could Not Be Read");
  }
  try {
    return { ...(await readYahooRule(underlying, date)), nseError };
  } catch (err) {
    return { error: `${nseError}; ${reason(err, `The ${underlying} Closes Could Not Be Fetched`)}` };
  }
}
