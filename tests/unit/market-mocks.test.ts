import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fovoltUrl } from "@/lib/market-volatility";
import { MOCK_FOVOLT, mockFovoltResponse } from "@/lib/test/mocks/volatility";
import { mockBars, mockChartResponse, MOCK_DAILY_VOL, MOCK_NOW_ISO } from "@/lib/test/mocks/yahoo";

import defaults from "../fixtures/default-inputs.json";

describe("deterministic Yahoo mock", () => {
  beforeAll(() => {
    process.env.TEST_MODE = "mock";
    process.env.TEST_NOW = MOCK_NOW_ISO;
  });
  afterAll(() => {
    delete process.env.TEST_MODE;
    delete process.env.TEST_NOW;
  });

  it("ends the completed closes on the fixed spots and adds today's partial bar", () => {
    const sensex = mockBars("^BSESN");
    expect(sensex.at(-2)!.close).toBe(76835.78);
    expect(new Date(sensex.at(-1)!.ts * 1000).toISOString().slice(0, 10)).toBe("2026-10-28");
    expect(mockBars("^NSEI").at(-2)!.close).toBe(23500);
    expect(mockBars("^BSESN")).toEqual(sensex);
  });

  it("serves range and period queries", () => {
    const month = mockChartResponse("https://query1.finance.yahoo.com/v8/finance/chart/%5EBSESN?interval=1d&range=1mo");
    expect(month.chart.result[0]!.timestamp.length).toBeGreaterThan(18);
    const p1 = Date.UTC(2026, 9, 1) / 1000;
    const p2 = Date.UTC(2026, 9, 3) / 1000;
    const window = mockChartResponse(`https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1d&period1=${p1}&period2=${p2}`);
    expect(window.chart.result[0]!.timestamp.length).toBe(2);
  });

  it("feeds the desk close rule through the market data functions", async () => {
    const { fetchLiveMarketLevels } = await import("@/lib/market-data");
    const levels = await fetchLiveMarketLevels();
    expect(levels.sensexLevel).toBe(76835.78);
    expect(levels.niftyLevel).toBe(23500);
    expect(levels.sessionPhase).toBe("open");
    expect(levels.valuationDate).toBe("2026-10-28");
  });

  it("seeds the closes with the mock daily volatility", () => {
    const closes = mockBars("^BSESN").slice(0, -1).map((b) => b.close);
    const returns = closes.slice(1).map((c, i) => Math.log(c / closes[i]!));
    const sd = Math.sqrt(returns.reduce((s, r) => s + r * r, 0) / returns.length);
    expect(Math.abs(sd - MOCK_DAILY_VOL)).toBeLessThan(0.001);
  });
});

describe("deterministic NSE FOVOLT mock", () => {
  beforeAll(() => {
    process.env.TEST_MODE = "mock";
    process.env.TEST_NOW = MOCK_NOW_ISO;
  });
  afterAll(() => {
    delete process.env.TEST_MODE;
    delete process.env.TEST_NOW;
  });

  it("has a file for each weekday before the mock day, and answers 404 for a weekend or the mock day itself", () => {
    const now = new Date(MOCK_NOW_ISO);
    expect(mockFovoltResponse(fovoltUrl("2026-10-27"), now).status).toBe(200);
    expect(mockFovoltResponse(fovoltUrl("2026-10-28"), now).status).toBe(404);
    expect(mockFovoltResponse(fovoltUrl("2026-10-25"), now).status).toBe(404);
    expect(mockFovoltResponse("https://nsearchives.nseindia.com/archives/nsccl/volt/other.csv", now).status).toBe(404);
  });

  it("fills Default Values with the volatility the default inputs fixture holds, from yesterday's file during the session", async () => {
    const { fetchMarketVolatility } = await import("@/lib/market-volatility");
    expect(await fetchMarketVolatility("Sensex", "2026-10-28")).toEqual({ underlying: "Sensex", dailyVol: defaults.inputs.dailyVol, annualVol: MOCK_FOVOLT.Sensex * Math.sqrt(365), fileDate: "2026-10-27", source: "nse-fovolt" });
    expect(await fetchMarketVolatility("Nifty", "2026-10-25")).toMatchObject({ dailyVol: MOCK_FOVOLT.Nifty, fileDate: "2026-10-23" });
  });
});
