import fs from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { annualVolFromDaily } from "@/lib/engine/volatility";
import { fetchMarketVolatility, fovoltUrl, MAX_WALK_BACK_DAYS, parseFovolt } from "@/lib/market-volatility";

/** The real NSE FOVOLT files of 19 and 20-Nov-2026. */
const fixture = (name: string) => fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "volatility", name), "utf8");
const NOV_20 = fixture("FOVOLT_20112026.csv");
const NOV_19 = fixture("FOVOLT_19112026.csv");

/** Columns A to F of the 20-Nov-2026 NIFTY and SENSEX rows. */
const NIFTY_NOV_20 = { close: 25800.6, previousClose: 25514.3, logReturn: 0.01115867, previousVol: 0.00862994, dailyVol: 0.00864466, annualVol: 0.16515603 };
const SENSEX_NOV_20 = { close: 83919.71, previousClose: 83021.75, logReturn: 0.01075789, previousVol: 0.0087957, dailyVol: 0.00880635, annualVol: 0.16824515 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The desk clock at an India time. */
function at(ymd: string, hhmm: string) {
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${ymd}T${hhmm}:00+05:30`));
}

/** NSE's archive holding the files given by India date; any other day answers 404, as the archive does. */
function archive(files: Record<string, string>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const m = /FOVOLT_(\d{2})(\d{2})(\d{4})\.csv$/.exec(url);
    const body = m ? files[`${m[3]}-${m[2]}-${m[1]}`] : undefined;
    return body ? new Response(body, { status: 200, headers: { "Content-Type": "text/csv" } }) : new Response("<!DOCTYPE html><html></html>", { status: 404 });
  });
  return calls;
}

/** The DDMMYYYY of each archive request, in order. */
const days = (calls: Array<{ url: string }>) => calls.map((c) => /FOVOLT_(\d{8})/.exec(c.url)?.[1]);

describe("NSE FOVOLT · the file", () => {
  it("lives on the archive host, named for its date as DDMMYYYY", () => {
    expect(fovoltUrl("2026-11-20")).toBe("https://nsearchives.nseindia.com/archives/nsccl/volt/FOVOLT_20112026.csv");
  });

  it("reads the NIFTY row of the real 20-Nov-2026 file, not BANKNIFTY, FINNIFTY, MIDCPNIFTY, NIFTYFPI or NIFTYNXT50", () => {
    expect(parseFovolt(NOV_20, "NIFTY")).toEqual({ fileDate: "2026-11-20", dailyVol: NIFTY_NOV_20.dailyVol, annualVol: NIFTY_NOV_20.annualVol });
    expect(parseFovolt(NOV_20, "BANKNIFTY")?.dailyVol).toBe(0.01054648);
    expect(parseFovolt(NOV_20, "NIFTYNXT50")?.dailyVol).toBe(0.01089214);
  });

  it("carries the SENSEX row too, not SENSEX50 or BANKEX, its close the Sensex close of the day", () => {
    expect(parseFovolt(NOV_20, "SENSEX")).toEqual({ fileDate: "2026-11-20", dailyVol: SENSEX_NOV_20.dailyVol, annualVol: SENSEX_NOV_20.annualVol });
    expect(parseFovolt(NOV_20, "SENSEX50")?.dailyVol).toBe(0.00858122);
    expect(NOV_20).toContain(`20-Nov-26,SENSEX,${SENSEX_NOV_20.close},${SENSEX_NOV_20.previousClose},`);
  });

  it("writes fractions, with annual equal to daily times the square root of 365 to the file's eight decimals", () => {
    for (const symbol of ["NIFTY", "SENSEX"]) {
      const row = parseFovolt(NOV_20, symbol)!;
      expect(row.dailyVol).toBeLessThan(0.05);
      expect(annualVolFromDaily(row.dailyVol)).toBeCloseTo(row.annualVol, 6);
    }
  });

  it("follows its header's rule: C is the log of A over B, and E is close to the root of 0.995 D squared plus 0.005 C squared", () => {
    for (const row of [NIFTY_NOV_20, SENSEX_NOV_20]) {
      expect(Math.log(row.close / row.previousClose)).toBeCloseTo(row.logReturn, 7);
      // The printed D and C meet the printed E to within 0.01%, not exactly: the app reads E as published and never recomputes it.
      const e = Math.sqrt(0.995 * row.previousVol ** 2 + 0.005 * row.logReturn ** 2);
      expect(Math.abs(e / row.dailyVol - 1)).toBeLessThan(1e-4);
    }
  });

  it("chains day to day: 19-Nov-2026's daily figure is 20-Nov-2026's previous day figure", () => {
    expect(parseFovolt(NOV_19, "NIFTY")).toMatchObject({ fileDate: "2026-11-19", dailyVol: NIFTY_NOV_20.previousVol });
    expect(parseFovolt(NOV_19, "SENSEX")).toMatchObject({ fileDate: "2026-11-19", dailyVol: SENSEX_NOV_20.previousVol });
  });

  it("reads a file written in percent, or with Windows line endings, as the same fractions", () => {
    const percent = NOV_20.split("\n")
      .map((line) => (line.includes(",NIFTY,") ? line.split(",").map((c, i) => (i >= 4 ? String(Number(c) * 100) : c)).join(",") : line))
      .join("\r\n");
    const row = parseFovolt(percent, "NIFTY")!;
    expect(row.dailyVol).toBeCloseTo(NIFTY_NOV_20.dailyVol, 10);
    expect(row.annualVol).toBeCloseTo(NIFTY_NOV_20.annualVol, 10);
  });

  it("gives nothing for a page that is not the file, a file without the row, or a row whose figures cannot be read", () => {
    expect(parseFovolt("<!DOCTYPE html><html><body>Access Denied</body></html>", "NIFTY")).toBeNull();
    expect(parseFovolt("", "NIFTY")).toBeNull();
    expect(parseFovolt(NOV_20.split("\n").filter((l) => !l.includes(",NIFTY,")).join("\n"), "NIFTY")).toBeNull();
    expect(parseFovolt(NOV_20.replace("0.00864466,  0.16515603", "0.00864466,  0.26515603"), "NIFTY")).toBeNull();
    expect(parseFovolt(NOV_20.replace("20-Nov-26,NIFTY,", "Friday,NIFTY,"), "NIFTY")).toBeNull();
  });
});

describe("NSE FOVOLT · walking back over weekends and holidays", () => {
  it("a Saturday asks for its own file, then reads Friday's, for Nifty and for Sensex", async () => {
    at("2026-11-21", "10:00");
    const calls = archive({ "2026-11-20": NOV_20 });
    expect(await fetchMarketVolatility("Nifty", "2026-11-21")).toEqual({ underlying: "Nifty", fileDate: "2026-11-20", dailyVol: NIFTY_NOV_20.dailyVol, annualVol: NIFTY_NOV_20.annualVol, source: "nse-fovolt" });
    expect(await fetchMarketVolatility("Sensex", "2026-11-21")).toEqual({ underlying: "Sensex", fileDate: "2026-11-20", dailyVol: SENSEX_NOV_20.dailyVol, annualVol: SENSEX_NOV_20.annualVol, source: "nse-fovolt" });
    expect(days(calls)).toEqual(["21112026", "20112026", "21112026", "20112026"]);
  });

  it("a Monday holiday walks back over the weekend to Friday's file", async () => {
    at("2026-11-24", "10:00");
    const calls = archive({ "2026-11-20": NOV_20 });
    expect(await fetchMarketVolatility("Sensex", "2026-11-23")).toMatchObject({ fileDate: "2026-11-20" });
    expect(days(calls)).toEqual(["23112026", "22112026", "21112026", "20112026"]);
  });

  it("today before the evening's file reads yesterday's, and a later date reads from today", async () => {
    at("2026-11-20", "11:00");
    const calls = archive({ "2026-11-19": NOV_19 });
    expect(await fetchMarketVolatility("Nifty", "2026-12-31")).toMatchObject({ fileDate: "2026-11-19", dailyVol: NIFTY_NOV_20.previousVol });
    expect(days(calls)).toEqual(["20112026", "19112026"]);
  });

  it("no file in the ten days before the date says so, after one request a day", async () => {
    at("2026-11-21", "10:00");
    const calls = archive({});
    expect(await fetchMarketVolatility("Nifty", "2026-11-21")).toEqual({ error: "No NSE FOVOLT File In The 10 Days To 21-Nov-2026" });
    expect(calls).toHaveLength(MAX_WALK_BACK_DAYS + 1);
    expect(days(calls).at(-1)).toBe("11112026");
  });

  it("a file without the underlying's row says which row is missing", async () => {
    at("2026-11-21", "10:00");
    archive({ "2026-11-20": NOV_20.split("\n").filter((l) => !l.includes(",SENSEX,")).join("\n") });
    expect(await fetchMarketVolatility("Sensex", "2026-11-20")).toEqual({ error: "NSE FOVOLT Had No Readable SENSEX Row" });
    expect(await fetchMarketVolatility("Nifty", "2026-11-20")).toMatchObject({ dailyVol: NIFTY_NOV_20.dailyVol });
  });
});

describe("NSE FOVOLT · failures stop at once with a reason", () => {
  it("NSE not answering: each request carries a timeout, and the walk stops at the first", async () => {
    at("2026-11-21", "10:00");
    const calls: Array<RequestInit | undefined> = [];
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      calls.push(init);
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(await fetchMarketVolatility("Nifty")).toEqual({ error: "NSE FOVOLT Could Not Be Reached" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("NSE answering 503 says so", async () => {
    at("2026-11-21", "10:00");
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    expect(await fetchMarketVolatility("Sensex")).toEqual({ error: "NSE FOVOLT Answered 503" });
  });

  it("a 200 that is not the file, such as a challenge page, is refused", async () => {
    at("2026-11-21", "10:00");
    vi.stubGlobal("fetch", async () => new Response("<!DOCTYPE html><html><body>Please enable JavaScript</body></html>", { status: 200 }));
    expect(await fetchMarketVolatility("Nifty")).toEqual({ error: "NSE FOVOLT Had No Readable NIFTY Or SENSEX Row" });
  });

  it("asks as a server would, with a plain user agent and no cookies", async () => {
    at("2026-11-21", "10:00");
    const calls = archive({ "2026-11-20": NOV_20 });
    await fetchMarketVolatility("Nifty");
    const headers = calls[0]!.init!.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe("Mozilla/5.0 Hedging-Sheet/1.0");
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain("cookie");
  });
});
