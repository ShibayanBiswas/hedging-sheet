/**
 * Live market sources, with no mock: both Yahoo closes, the session status, the Nifty daily volatility from NSE FOVOLT
 * and the Sensex daily volatility from the FOVOLT rule on the Yahoo closes.
 *
 *   npm run verify:yahoo
 */
import { fetchLiveMarketLevels } from "../lib/market-data";
import { fetchMarketVolatility } from "../lib/market-volatility";

let failures = 0;
function check(label: string, ok: boolean, detail: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}  (${detail})`);
  if (!ok) failures += 1;
}

async function main() {
  const levels = await fetchLiveMarketLevels();
  check("Source", levels.source === "yahoo", String(levels.source));
  check("Sensex close", Number(levels.sensexLevel) > 10_000, `${levels.sensexLevel} as of ${levels.priceAsOfDate}`);
  check("Nifty close", Number(levels.niftyLevel) > 5_000, `${levels.niftyLevel} as of ${levels.priceAsOfDate}`);
  check("Session status", Boolean(levels.sessionPhase), String(levels.sessionPhase));
  for (const u of ["Sensex", "Nifty"] as const) {
    const v = await fetchMarketVolatility(u);
    if ("error" in v) {
      check(`${u} daily volatility`, false, v.error);
      continue;
    }
    check(`${u} daily volatility`, v.dailyVol > 0.001 && v.dailyVol < 0.05, `${v.dailyVol} from ${v.source} of ${v.fileDate}`);
  }
  if (failures) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
