import { afterEach, describe, expect, it, vi } from "vitest";

import { GET as getLevels } from "@/app/api/market/levels/route";
import { GET as getVolatility } from "@/app/api/market/volatility/route";
import { fetchLiveMarketLevels } from "@/lib/market-data";
import { resetMarketFailures } from "@/lib/server/market-window";
import { mockFovoltCsv } from "@/lib/test/mocks/volatility";

type Bar = [ymd: string, close: number | null];

/** A Yahoo chart answer with one bar per date at 09:15 IST. */
function chart(bars: Bar[], previousClose?: number) {
  return {
    chart: {
      result: [
        {
          meta: { previousClose },
          timestamp: bars.map(([d]) => Date.parse(`${d}T03:45:00Z`) / 1000),
          indicators: { quote: [{ close: bars.map(([, c]) => c) }] },
        },
      ],
    },
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Weekday closes between two dates, walking up by 0.5% a day with a small wobble. */
function weekdays(from: string, to: string): Bar[] {
  const out: Bar[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  let close = 76000;
  for (let i = 0; d <= new Date(`${to}T00:00:00Z`); i++) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      close *= 1 + (i % 2 ? 0.005 : -0.004);
      out.push([d.toISOString().slice(0, 10), Math.round(close * 100) / 100]);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function answer(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetMarketFailures();
});

/** 28-Oct-2026 10:00 IST, a Wednesday during the session. */
const WEDNESDAY_MORNING = new Date("2026-10-28T04:30:00.000Z");

describe("Edge · Spot · Yahoo", () => {
  it("Yahoo Down On Every Host Gives No Level And Says So, Never A 0 Or A NaN", async () => {
    answer(() => json({ error: "down" }, 503));
    const levels = await fetchLiveMarketLevels(WEDNESDAY_MORNING);
    expect(levels).toMatchObject({ source: "unavailable", sensexLevel: null, niftyLevel: null, priceAsOfDate: null });
    const res = await getLevels();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: "unavailable", sensexLevel: null });
    // A failed read is never kept at the edge: the next request asks Yahoo again.
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("Yahoo Slow: Each Request Carries A Timeout, And A Host That Times Out Hands Over To The Next", async () => {
    const calls = answer((url) => {
      if (url.includes("query1")) throw new DOMException("The operation timed out.", "TimeoutError");
      return json(chart(weekdays("2026-10-01", "2026-10-28")));
    });
    const levels = await fetchLiveMarketLevels(WEDNESDAY_MORNING);
    expect(levels.source).toBe("yahoo");
    expect(levels.sensexLevel).toBeGreaterThan(0);
    expect(calls.every((c) => c.init?.signal instanceof AbortSignal)).toBe(true);
    expect(calls.some((c) => c.url.includes("query2"))).toBe(true);
  });

  it("A Stale Close On A Weekend Is The Last Session's Close, Marked As Holiday Or Weekend", async () => {
    answer(() => json(chart(weekdays("2026-10-01", "2026-10-30"))));
    const saturday = new Date("2026-10-31T04:30:00.000Z");
    const levels = await fetchLiveMarketLevels(saturday);
    expect(levels).toMatchObject({ priceAsOfDate: "2026-10-30", sessionPhase: "holiday_or_weekend", source: "yahoo" });
  });

  it("A Holiday Close: After The Session With No Bar For Today, The Last Close Is Used And Marked", async () => {
    answer(() => json(chart(weekdays("2026-10-01", "2026-10-27"))));
    const afterClose = new Date("2026-10-28T11:00:00.000Z");
    const levels = await fetchLiveMarketLevels(afterClose);
    expect(levels).toMatchObject({ priceAsOfDate: "2026-10-27", spotKind: "last_close", sessionPhase: "holiday_or_weekend" });
  });

  it("Today's Partial Bar During The Session Is Never Used As The Close", async () => {
    answer(() => json(chart([...weekdays("2026-10-01", "2026-10-27"), ["2026-10-28", 99999]])));
    const levels = await fetchLiveMarketLevels(WEDNESDAY_MORNING);
    expect(levels.priceAsOfDate).toBe("2026-10-27");
    expect(levels.sensexLevel).not.toBe(99999);
  });
});

describe("Edge · Volatility · NSE FOVOLT", () => {
  const getVol = (query: string) => getVolatility(new Request(`http://localhost/api/market/volatility?${query}`));

  it("NSE Down Falls Back To The FOVOLT Rule On The Yahoo Closes, Labelled As Such", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(WEDNESDAY_MORNING);
    answer((url) => {
      if (url.includes("nsearchives")) throw new DOMException("The operation timed out.", "TimeoutError");
      return json(chart(weekdays("2023-06-01", "2026-10-28")));
    });
    const res = await getVol("underlying=Sensex&date=2026-10-28");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ underlying: "Sensex", source: "yahoo-closes", fileDate: "2026-10-27", nseError: "NSE FOVOLT Could Not Be Reached" });
  });

  it("NSE And Yahoo Both Down Give A 502 With Both Reasons, Never A 0 Or A NaN", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(WEDNESDAY_MORNING);
    answer(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    const res = await getVol("underlying=Sensex&date=2026-10-28");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ underlying: "Sensex", error: "NSE FOVOLT Could Not Be Reached; The Sensex Closes Could Not Be Fetched" });
  });

  it("A Valuation Date On A Weekend Reads The Friday File; One Past Today Reads From Today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(WEDNESDAY_MORNING);
    const calls = answer((url) => (url.includes("FOVOLT_23102026") || url.includes("FOVOLT_27102026") ? new Response(mockFovoltCsv(url.includes("23102026") ? "2026-10-23" : "2026-10-27")) : new Response("", { status: 404 })));
    expect(await (await getVol("underlying=Nifty&date=2026-10-25")).json()).toMatchObject({ fileDate: "2026-10-23" });
    expect(await (await getVol("underlying=Nifty&date=2027-01-01")).json()).toMatchObject({ fileDate: "2026-10-27" });
    expect(calls.map((c) => /FOVOLT_(\d{8})/.exec(c.url)?.[1])).toEqual(["25102026", "24102026", "23102026", "28102026", "27102026"]);
  });

  it("A Date That Is Not A Calendar Day, Or Not Written YYYY-MM-DD, Is Refused With A 400 Before NSE Is Asked", async () => {
    const calls = answer(() => new Response("", { status: 404 }));
    for (const query of ["underlying=Nifty&date=2026-02-30", "underlying=Nifty&date=28-10-2026", "underlying=Nifty&date=", "underlying=Bitcoin"]) {
      expect((await getVol(query)).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it("A Date Older Than Ten Years Is Refused Before NSE Is Asked", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(WEDNESDAY_MORNING);
    const calls = answer(() => new Response("", { status: 404 }));
    const res = await getVol("underlying=Nifty&date=2010-01-04");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Pass a date in the last ten years." });
    expect(calls).toHaveLength(0);
  });

  it("A Failure Is Kept For A Minute: The Same Request Again Asks Neither NSE Nor Yahoo", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(WEDNESDAY_MORNING);
    const calls = answer(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect((await getVol("underlying=Sensex&date=2026-10-27")).status).toBe(502);
    const asked = calls.length;
    expect(asked).toBeGreaterThan(0);
    expect((await getVol("underlying=Sensex&date=2026-10-27")).status).toBe(502);
    expect(calls).toHaveLength(asked);
  });
});
