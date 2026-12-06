import { NextResponse } from "next/server";

import { isValidYmd } from "@/lib/engine/dates";
import { fetchMarketVolatility } from "@/lib/market-volatility";
import { dateInWindow, recentFailure, rememberFailure } from "@/lib/server/market-window";
import { UNDERLYINGS } from "@/lib/underlyings";

export const dynamic = "force-dynamic";

/** The daily volatility on or before `date` (YYYY-MM-DD, today when left out): NSE FOVOLT for Nifty, the FOVOLT rule on the closes for Sensex. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const underlying = UNDERLYINGS.find((u) => u === params.get("underlying"));
  if (!underlying) return NextResponse.json({ error: `Choose an underlying: ${UNDERLYINGS.join(" or ")}.` }, { status: 400 });
  const date = params.get("date");
  if (date != null && !(/^\d{4}-\d{2}-\d{2}$/.test(date) && isValidYmd(date))) {
    return NextResponse.json({ error: "Pass date as YYYY-MM-DD." }, { status: 400 });
  }
  // A date in the last ten years, a later one read as today; NSE and Yahoo are not asked for an older one.
  const onOrBefore = date == null ? null : dateInWindow(date);
  if (date != null && onOrBefore == null) return NextResponse.json({ error: "Pass a date in the last ten years." }, { status: 400 });
  // The same failing request within a minute gets the same answer from this instance, without asking NSE and Yahoo again.
  const key = `volatility|${underlying}|${onOrBefore ?? "today"}`;
  const failed = recentFailure<string>(key);
  if (failed) return NextResponse.json({ underlying, error: failed }, { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } });
  const result = await fetchMarketVolatility(underlying, onOrBefore);
  if ("error" in result) {
    rememberFailure(key, result.error);
    return NextResponse.json({ underlying, error: result.error }, { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } });
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
