/**
 * Deterministic NSE FOVOLT files for TEST_MODE=mock and the API tests. As the archive does, a weekday before today has
 * its file and any other day answers 404: a weekend, or today, whose file NSE publishes only after the close.
 */
import { istTodayYmd } from "@/lib/engine/dates";

import { MOCK_NOW_ISO } from "./yahoo";

/**
 * The daily volatility in every mock file. NIFTY's is the real 20-Nov-2026 file's. SENSEX's is the one the default inputs
 * fixture and the frozen regression were priced on, so Default Values at the mock clock prices as they do.
 */
export const MOCK_FOVOLT = { Nifty: 0.00864466, Sensex: 0.008737487838572993 } as const;

const sensexAnnual = MOCK_FOVOLT.Sensex * Math.sqrt(365);

/** The real FOVOLT header, columns A to N. */
const HEADER =
  "Date, Symbol, Underlying Close Price (A), Underlying Previous Day Close Price (B), Underlying Log Returns (C) = LN(A/B), Previous Day Underlying Volatility (D), Current Day Underlying Daily Volatility (E) = Sqrt (0.995*D*D + 0.005* C*C), Underlying Annualised Volatility (F) = E*sqrt(365), Futures Close Price (G), Futures Previous Day Close Price (H), Futures Log Returns (I) = LN(G/H), Previous Day Futures Volatility (J), Current Day Futures Daily Volatility (K) = Sqrt (0.995*J*J + 0.005* I*I), Futures Annualised Volatility (L) = K*sqrt(365), Applicable Daily Volatility (M) = Max (E or K), Applicable Annualised Volatility (N) = Max (F or L)";

/**
 * Rows after the date, from the real 20-Nov-2026 file, with the mock SENSEX figures: NIFTY and SENSEX sit beside
 * symbols that contain their names.
 */
const ROWS = [
  "BANKNIFTY,64635.2,63063,  0.02462493,  0.01042791,  0.01054648,  0.20149021,64556.6,63079.6,  0.02314494,  0.01020572,  0.01031104,  0.19699223,  0.01054648,  0.20149021",
  "NIFTY,25800.6,25514.3,  0.01115867,  0.00862994,  0.00864466,  0.16515603,25775.3,25533,  0.00944494,  0.00864161,  0.00864596,  0.16518084,  0.00864596,  0.16518084",
  "NIFTYNXT50,73207.25,72889.75,  0.00434643,  0.01091506,  0.01089214,  0.20809408,72930.4,72729.4,  0.00275986,  0.01071502,  0.01068990,  0.20423032,  0.01089214,  0.20809408",
  `SENSEX,76835.78,76000.00,  0.01092713,  0.00873000,  ${MOCK_FOVOLT.Sensex},  ${sensexAnnual},76900.00,76050.00,  0.01111474,  0.00857100,  0.00858214,  0.16396161,  ${MOCK_FOVOLT.Sensex},  ${sensexAnnual}`,
  "SENSEX50,27081.03,26805.02,  0.01024430,  0.00857205,  0.00858122,  0.16394397,27106.63,26834.6,  0.01008625,  0.00857557,  0.00858376,  0.16399253,  0.00858376,  0.16399253",
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A FOVOLT file for an India date, its rows dated dd-Mon-yy as NSE writes them. */
export function mockFovoltCsv(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  const date = `${d}-${MONTHS[Number(m) - 1]}-${y!.slice(2)}`;
  return `${[HEADER, ...ROWS.map((row) => `${date},${row}`)].join("\n")}\n`;
}

/** The archive's answer for a FOVOLT address at `now`. */
export function mockFovoltResponse(url: string, now: Date): Response {
  const m = /FOVOLT_(\d{2})(\d{2})(\d{4})\.csv$/.exec(new URL(url).pathname);
  const ymd = m ? `${m[3]}-${m[2]}-${m[1]}` : "";
  const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  if (!m || weekday === 0 || weekday === 6 || ymd >= istTodayYmd(now)) {
    return new Response("<!DOCTYPE html><html><body>Not Found</body></html>", { status: 404, headers: { "Content-Type": "text/html" } });
  }
  return new Response(mockFovoltCsv(ymd), { status: 200, headers: { "Content-Type": "text/csv" } });
}

function isMockMode(): boolean {
  return typeof process !== "undefined" && process.env.TEST_MODE === "mock";
}

/** An exchange host that has not answered in this long is treated as down, and the field is left for typing. */
const VOLATILITY_TIMEOUT_MS = 6_000;

/** fetch for the volatility files: the real network with a timeout, or the deterministic archive in mock mode. */
export async function volatilityFetch(url: string, init?: RequestInit): Promise<Response> {
  if (!isMockMode()) return fetch(url, { ...init, signal: AbortSignal.timeout(VOLATILITY_TIMEOUT_MS) });
  return mockFovoltResponse(url, new Date(process.env.TEST_NOW ?? MOCK_NOW_ISO));
}
