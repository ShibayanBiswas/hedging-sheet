import { NextResponse } from "next/server";

import { fetchLiveMarketLevels } from "@/lib/market-data";

export const dynamic = "force-dynamic";

/**
 * The edge keeps the closes for 30 seconds and serves the last copy for up to 2 minutes more while it fetches the next, as
 * Primary and Secondary do: the levels stay effectively live, and Yahoo hears from the edge, not from every page view. A read
 * that found no close is never kept, so the next request asks Yahoo again.
 */
const LEVELS_CACHE_CONTROL = "public, s-maxage=30, stale-while-revalidate=120";

export async function GET() {
  const levels = await fetchLiveMarketLevels();
  return NextResponse.json(levels, { headers: { "Cache-Control": levels.source === "yahoo" ? LEVELS_CACHE_CONTROL : "no-store, max-age=0" } });
}
