/**
 * Writes the deterministic test fixtures: the surface and surface parameters the mock database is seeded with,
 * and the default inputs at the mock clock. Run once; the files are reviewed and committed.
 *
 *   npx tsx scripts/build-test-fixtures.ts
 */
import fs from "node:fs";
import path from "node:path";

import { defaultInputs, seedMarketData } from "../lib/engine/defaults";
import { MOCK_NOW_ISO, MOCK_SPOTS } from "../lib/test/mocks/yahoo";

async function main() {
  process.env.TEST_MODE = "mock";
  process.env.TEST_NOW = MOCK_NOW_ISO;
  const { fetchIndexAtDate } = await import("../lib/market-data");
  const { fetchMarketVolatility } = await import("../lib/market-volatility");
  const dir = path.join(process.cwd(), "tests", "fixtures");
  fs.mkdirSync(dir, { recursive: true });
  const write = (name: string, data: unknown) => {
    fs.writeFileSync(path.join(dir, name), `${JSON.stringify(data, null, 2)}\n`);
    console.log("Wrote", `tests/fixtures/${name}`);
  };

  const market = seedMarketData();
  // The fixture surface is marked at the closes on or before its month's 1st, stored with it as its own Reference Prices.
  const anchors = await fetchIndexAtDate("2026-10-01");
  write("surface.json", {
    ...market.surface,
    monthKey: "2026-10",
    label: "October 2026 Volatility Surface",
    referenceUnderlyingPrice: anchors.niftyLevel,
    referenceSensexPrice: anchors.sensexLevel,
  });
  write("pricing-params.json", { ...market.params, monthKey: "2026-10" });

  // The SENSEX row of the mock NSE FOVOLT file, as Default Values fills it.
  const vol = await fetchMarketVolatility("Sensex", "2026-10-28");
  if ("error" in vol) throw new Error(vol.error);
  write("default-inputs.json", {
    note: "Default Values mode at the mock clock, 28-Oct-2026 10:00 IST, with the mock Sensex close and mock volatility.",
    inputs: defaultInputs({ valuationDate: "2026-10-28", spot: MOCK_SPOTS["^BSESN"], dailyVol: vol.dailyVol }),
    dailyVolFileDate: vol.fileDate,
  });
}

void main();
