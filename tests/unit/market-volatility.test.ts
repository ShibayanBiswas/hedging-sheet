import fs from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { annualVolFromDaily } from "@/lib/engine/volatility";
import { fetchMarketVolatility, FOVOLT_LAMBDA, fovoltRuleVol, fovoltUrl, MAX_WALK_BACK_DAYS, parseFovolt, SEED_RETURNS } from "@/lib/market-volatility";

/** The real NSE FOVOLT files of 19 and 20-Nov-2026, and five years of Yahoo closes to 20-Nov-2026. */
const fixture = (name: string) => fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "volatility", name), "utf8");
const NOV_20 = fixture("FOVOLT_20112026.csv");
const NOV_19 = fixture("FOVOLT_19112026.csv");
const yahooCloses = (name: string, to: string) =>
  fixture(name)
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(","))
    .filter(([d]) => d! <= to)
    .map(([, c]) => Number(c));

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

type Answer = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** NSE's archive and Yahoo, each answered as the test says; every request is kept. */
function serve({ nse, yahoo }: { nse: Answer; yahoo?: Answer }) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.includes("finance.yahoo.com")) return (yahoo ?? (() => new Response("down", { status: 503 })))(url, init);
    return nse(url, init);
  });
  return {
    nse: () => calls.filter((c) => c.url.includes("nsearchives")),
    yahoo: () => calls.filter((c) => c.url.includes("finance.yahoo.com")),
  };
}

/** The archive holding the files given by India date; any other day answers 404, as the archive does. */
const archive =
  (files: Record<string, string>): Answer =>
  (url) => {
    const m = /FOVOLT_(\d{2})(\d{2})(\d{4})\.csv$/.exec(url);
    const body = m ? files[`${m[3]}-${m[2]}-${m[1]}`] : undefined;
    return body ? new Response(body, { status: 200, headers: { "Content-Type": "text/csv" } }) : new Response("<!DOCTYPE html><html></html>", { status: 404 });
  };

const timeout: Answer = () => {
  throw new DOMException("The operation timed out.", "TimeoutError");
};

/** The DDMMYYYY of each archive request, in order. */
const days = (calls: Array<{ url: string }>) => calls.map((c) => /FOVOLT_(\d{8})/.exec(c.url)?.[1]);

/** A Yahoo chart answer with one bar a day at 09:15 IST. */
function chart(bars: Array<[string, number]>): Answer {
  const body = { chart: { result: [{ meta: {}, timestamp: bars.map(([d]) => Date.parse(`${d}T03:45:00Z`) / 1000), indicators: { quote: [{ close: bars.map(([, c]) => c) }] } }] } };
  return () => Response.json(body);
}

/** `count` weekday closes ending on `to`, moving up 1.1% and down 1% in turn. */
function weekdaysTo(to: string, count: number): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  const d = new Date(`${to}T00:00:00Z`);
  let close = 80000;
  while (out.length < count) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      out.unshift([d.toISOString().slice(0, 10), Math.round(close * 100) / 100]);
      close /= out.length % 2 ? 1.011 : 0.99;
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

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
  it("a Saturday asks for its own file, then reads Friday's, for Nifty and for Sensex, and never asks Yahoo", async () => {
    at("2026-11-21", "10:00");
    const calls = serve({ nse: archive({ "2026-11-20": NOV_20 }) });
    expect(await fetchMarketVolatility("Nifty", "2026-11-21")).toEqual({ underlying: "Nifty", fileDate: "2026-11-20", dailyVol: NIFTY_NOV_20.dailyVol, annualVol: NIFTY_NOV_20.annualVol, source: "nse-fovolt" });
    expect(await fetchMarketVolatility("Sensex", "2026-11-21")).toEqual({ underlying: "Sensex", fileDate: "2026-11-20", dailyVol: SENSEX_NOV_20.dailyVol, annualVol: SENSEX_NOV_20.annualVol, source: "nse-fovolt" });
    expect(days(calls.nse())).toEqual(["21112026", "20112026", "21112026", "20112026"]);
    expect(calls.yahoo()).toHaveLength(0);
  });

  it("a Monday holiday walks back over the weekend to Friday's file", async () => {
    at("2026-11-24", "10:00");
    const calls = serve({ nse: archive({ "2026-11-20": NOV_20 }) });
    expect(await fetchMarketVolatility("Sensex", "2026-11-23")).toMatchObject({ fileDate: "2026-11-20", source: "nse-fovolt" });
    expect(days(calls.nse())).toEqual(["23112026", "22112026", "21112026", "20112026"]);
  });

  it("today before its file is out reads yesterday's, and a later date reads from today", async () => {
    at("2026-11-20", "11:00");
    const calls = serve({ nse: archive({ "2026-11-19": NOV_19 }) });
    expect(await fetchMarketVolatility("Nifty", "2026-12-31")).toMatchObject({ fileDate: "2026-11-19", dailyVol: NIFTY_NOV_20.previousVol });
    expect(days(calls.nse())).toEqual(["20112026", "19112026"]);
  });

  it("asks as a server would, with a plain user agent, no cookies and a timeout", async () => {
    at("2026-11-21", "10:00");
    const calls = serve({ nse: archive({ "2026-11-20": NOV_20 }) });
    await fetchMarketVolatility("Nifty");
    const init = calls.nse()[0]!.init!;
    const headers = init.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe("Mozilla/5.0 Hedging-Sheet/1.0");
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain("cookie");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("FOVOLT rule · the fallback's arithmetic", () => {
  it("matches the closed form on a fixed series: a 1% move a day, up and down in turn", () => {
    const extra = 600;
    const closes = [100];
    for (let i = 0; i < SEED_RETURNS + extra; i++) closes.push(closes.at(-1)! * Math.exp(i % 2 ? -0.01 : 0.01));
    // The seed is the sample variance of 250 returns of ±1% with mean 0; every later r² is 1e-4.
    const seed = (SEED_RETURNS * 1e-4) / (SEED_RETURNS - 1);
    const expected = Math.sqrt(1e-4 + (seed - 1e-4) * FOVOLT_LAMBDA ** extra);
    expect(fovoltRuleVol(closes)).toBeCloseTo(expected, 12);
  });

  it("follows the header's rule on NSE's own row: E is close to the root of 0.995 D squared plus 0.005 C squared", () => {
    for (const row of [NIFTY_NOV_20, SENSEX_NOV_20]) {
      expect(Math.log(row.close / row.previousClose)).toBeCloseTo(row.logReturn, 7);
      // The printed D and C meet the printed E to within 0.01%, not exactly: the app reads E as published and never recomputes it.
      const e = Math.sqrt(FOVOLT_LAMBDA * row.previousVol ** 2 + (1 - FOVOLT_LAMBDA) * row.logReturn ** 2);
      expect(Math.abs(e / row.dailyVol - 1)).toBeLessThan(1e-4);
    }
  });

  it("on five years of Yahoo closes lands within 0.002 percentage points of NSE's file, for NIFTY and SENSEX on 19 and 20-Nov-2026", () => {
    const cases = [
      { closes: "nifty-closes-yahoo.csv", to: "2026-11-20", nse: NIFTY_NOV_20.dailyVol },
      { closes: "nifty-closes-yahoo.csv", to: "2026-11-19", nse: NIFTY_NOV_20.previousVol },
      { closes: "sensex-closes-yahoo.csv", to: "2026-11-20", nse: SENSEX_NOV_20.dailyVol },
      { closes: "sensex-closes-yahoo.csv", to: "2026-11-19", nse: SENSEX_NOV_20.previousVol },
    ];
    for (const c of cases) {
      const vol = fovoltRuleVol(yahooCloses(c.closes, c.to))!;
      expect(Math.abs(vol - c.nse), `${c.closes} to ${c.to}: ${vol} against ${c.nse}`).toBeLessThan(0.00002);
    }
    // 20-Nov-2026: the rule gives 0.86305% against NSE's 0.86447% for NIFTY, 0.87925% against 0.88064% for SENSEX.
    expect(fovoltRuleVol(yahooCloses("nifty-closes-yahoo.csv", "2026-11-20"))! * 100).toBeCloseTo(0.86305, 5);
  });

  it("needs a year of returns to seed it and two more to run it", () => {
    const closes = weekdaysTo("2026-11-20", SEED_RETURNS + 501).map(([, c]) => c);
    expect(fovoltRuleVol(closes.slice(1))).toBeNull();
    expect(fovoltRuleVol(closes)).toBeGreaterThan(0);
  });
});

describe("FOVOLT rule on Yahoo closes · the fallback when NSE's file cannot be read", () => {
  const yahoo = chart(weekdaysTo("2026-11-20", 1300));

  it("NSE not answering: one request, then the rule on the Yahoo closes, labelled as such", async () => {
    at("2026-11-21", "10:00");
    const calls = serve({ nse: timeout, yahoo });
    const vol = await fetchMarketVolatility("Nifty", "2026-11-20");
    expect(vol).toMatchObject({ underlying: "Nifty", fileDate: "2026-11-20", source: "yahoo-closes", nseError: "NSE FOVOLT Could Not Be Reached" });
    if ("error" in vol) throw new Error(vol.error);
    expect(vol.dailyVol).toBeGreaterThan(0.009);
    expect(vol.dailyVol).toBeLessThan(0.012);
    expect(vol.annualVol).toBeCloseTo(annualVolFromDaily(vol.dailyVol), 12);
    expect(calls.nse()).toHaveLength(1);
    expect(calls.yahoo().length).toBeGreaterThan(0);
  });

  it("NSE refusing, sending a page that is not the file, or having no file in ten days: the same fallback", async () => {
    at("2026-11-21", "10:00");
    serve({ nse: () => new Response("busy", { status: 503 }), yahoo });
    expect(await fetchMarketVolatility("Sensex", "2026-11-20")).toMatchObject({ source: "yahoo-closes", nseError: "NSE FOVOLT Answered 503" });
    serve({ nse: () => new Response("<!DOCTYPE html><html><body>Please enable JavaScript</body></html>", { status: 200 }), yahoo });
    expect(await fetchMarketVolatility("Nifty", "2026-11-19")).toMatchObject({ source: "yahoo-closes", fileDate: "2026-11-19", nseError: "NSE FOVOLT Had No Readable NIFTY Or SENSEX Row" });
    const calls = serve({ nse: archive({}), yahoo });
    expect(await fetchMarketVolatility("Sensex", "2026-11-19")).toMatchObject({ source: "yahoo-closes", nseError: "No NSE FOVOLT File In The 10 Days To 19-Nov-2026" });
    expect(calls.nse()).toHaveLength(MAX_WALK_BACK_DAYS + 1);
  });

  it("a file without the underlying's row falls back for that underlying only", async () => {
    at("2026-11-21", "10:00");
    serve({ nse: archive({ "2026-11-18": NOV_20.split("\n").filter((l) => !l.includes(",SENSEX,")).join("\n") }), yahoo });
    expect(await fetchMarketVolatility("Sensex", "2026-11-18")).toMatchObject({ source: "yahoo-closes", nseError: "NSE FOVOLT Had No Readable SENSEX Row" });
    expect(await fetchMarketVolatility("Nifty", "2026-11-18")).toMatchObject({ source: "nse-fovolt", dailyVol: NIFTY_NOV_20.dailyVol });
  });

  it("uses the close on or before the date by the desk rule: during the session yesterday's, after it today's", async () => {
    const todayBar = chart(weekdaysTo("2026-11-20", 1300));
    at("2026-11-20", "10:00");
    serve({ nse: timeout, yahoo: todayBar });
    expect(await fetchMarketVolatility("Nifty", "2026-11-20")).toMatchObject({ source: "yahoo-closes", fileDate: "2026-11-19" });
    at("2026-11-20", "16:00");
    serve({ nse: timeout, yahoo: todayBar });
    expect(await fetchMarketVolatility("Nifty", "2026-11-20")).toMatchObject({ source: "yahoo-closes", fileDate: "2026-11-20" });
  });

  it("both failing gives both reasons, and no figure", async () => {
    at("2026-11-21", "10:00");
    serve({ nse: timeout });
    expect(await fetchMarketVolatility("Nifty", "2026-11-17")).toEqual({ error: "NSE FOVOLT Could Not Be Reached; The Nifty Closes Could Not Be Fetched" });
    serve({ nse: timeout, yahoo: chart(weekdaysTo("2026-09-01", 1000)) });
    expect(await fetchMarketVolatility("Nifty", "2026-10-15")).toEqual({ error: "NSE FOVOLT Could Not Be Reached; No Nifty Close In The 10 Days To 15-Oct-2026" });
    serve({ nse: timeout, yahoo: chart(weekdaysTo("2026-11-13", 300)) });
    expect(await fetchMarketVolatility("Sensex", "2026-11-16")).toEqual({ error: "NSE FOVOLT Could Not Be Reached; Too Few Sensex Closes For The FOVOLT Rule" });
  });
});
