import { NextResponse } from "next/server";

import { isValidYmd } from "@/lib/engine/dates";
import { fetchIndexAtDate } from "@/lib/market-data";
import { dateInWindow, recentFailure, rememberFailure } from "@/lib/server/market-window";

export const dynamic = "force-dynamic";

type Levels = Awaited<ReturnType<typeof fetchIndexAtDate>>;

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get("date") ?? "";
  if (!(/^\d{4}-\d{2}-\d{2}$/.test(date) && isValidYmd(date))) {
    return NextResponse.json({ error: "Pass date as YYYY-MM-DD." }, { status: 400 });
  }
  // A date in the last ten years, a later one read as today; Yahoo is not asked for an older one.
  const day = dateInWindow(date);
  if (!day) return NextResponse.json({ error: "Pass a date in the last ten years." }, { status: 400 });
  // A close Yahoo did not give within the last minute is not asked for again by this instance.
  const key = `index-at-date|${day}`;
  const levels = recentFailure<Levels>(key) ?? (await fetchIndexAtDate(day));
  if (levels.source !== "yahoo") rememberFailure(key, levels);
  return NextResponse.json(levels, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
