import { defineConfig, devices } from "@playwright/test";

import { bypassTarget } from "./scripts/bypass-target";

/**
 * Mock mode by default: scripts/e2e-server.ts runs Next with TEST_MODE=mock against an in-memory Mongo.
 * With BASE_URL set, only the read-only prod projects run against that deployment.
 */
const external = process.env.BASE_URL;
/** Protected preview deployments need Vercel's automation bypass; e2e/support/bypass.ts sends it, to that origin only. */
const bypass = external && bypassTarget(external) === "trusted" ? process.env.VERCEL_AUTOMATION_BYPASS_SECRET : undefined;
const port = Number(process.env.E2E_PORT ?? 3006);
const ci = Boolean(process.env.CI);
/** scripts/test-run.ts points this at reports/<timestamp>; plain runs keep the usual folders. */
const reports = process.env.REPORT_DIR;

/**
 * The laptop runs Chromium only on 2 workers with no video. Every browser runs in CI, against Vercel, or locally with
 * PW_FULL=1 (npm run test:local:full); E2E_FULL_WIDTHS=1 adds the other device widths, as test:local:full and test:vercel do.
 */
const full = ci || process.env.PW_FULL === "1";

/** Specs that need one engine (Chrome DevTools metrics, pixel baselines) or a live deployment. */
const CHROMIUM_ONLY = [/visual\//, /perf\.spec/, /responsive\//, /market-data\.spec/, /layout\.spec/, /numbers\.spec/, /pipeline\//];
/** Specs that save to the shared test database: they run alone, after every read-only spec. */
const WRITES = [/market-data\.spec/, /default[\\/](default-mode|parity)\.spec/];
const desktop = { viewport: { width: 1440, height: 900 } };
/**
 * The pixel baselines, tagged @visual, run in the visual project alone: npm run test:visual and the Visual Baselines workflow, in
 * the Playwright image. A grep on the command line does not reach a project another one depends on, so the e2e projects leave
 * them out in their own settings.
 */
const VISUAL_TAG = /@visual/;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 20_000, toHaveScreenshot: { maxDiffPixelRatio: 0.001, animations: "disabled", caret: "hide" } },
  fullyParallel: false,
  workers: full ? 1 : 2,
  retries: ci ? 1 : 0,
  globalTeardown: "./e2e/global-teardown.ts",
  reporter: [
    ["list"],
    // Failed API calls quote their request headers, and this report zips that text where scripts/test-run.ts cannot clean it.
    ...(bypass ? [] : ([["html", { outputFolder: reports ? `${reports}/playwright-html` : "playwright-report", open: "never" }]] as const)),
    // JUnit has no skip reasons or annotations in this Playwright version; the sign-off reads them, and the bundle and run numbers, from this file.
    ...(bypass ? [] : ([["json", { outputFile: reports ? `${reports}/results.json` : "test-results/results.json" }]] as const)),
    ["junit", { outputFile: reports ? `${reports}/junit-e2e.xml` : "test-results/junit-e2e.xml" }],
  ],
  outputDir: reports ? `${reports}/traces` : "test-results/playwright",
  snapshotPathTemplate: "e2e/visual/__screenshots__/{projectName}/{platform}/{arg}{ext}",
  // Baselines are Linux only, made and compared in CI, so font rendering on other systems never fails them.
  ignoreSnapshots: process.platform !== "linux",
  use: {
    baseURL: external ?? `http://localhost:${port}`,
    // A trace records request headers and is uploaded as an artifact, so there is none while the secret is sent.
    trace: bypass ? "off" : "retain-on-failure",
    video: full ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
    acceptDownloads: true,
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
  },
  projects: external
    ? [
        { name: "prod", testMatch: /prod-smoke\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...desktop } },
        // npm run test:prod is the five smoke checks alone; npm run test:vercel runs every project here.
        { name: "prod-live", testMatch: /(market-data|strikes|crawl)\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...desktop } },
        { name: "prod-firefox", testMatch: /crawl\.spec\.ts/, use: { ...devices["Desktop Firefox"], ...desktop } },
        { name: "prod-webkit", testMatch: /crawl\.spec\.ts/, use: { ...devices["Desktop Safari"], ...desktop } },
        // Read-only layout checks on live data; the screenshots need the mock data, so R8 stays local.
        { name: "prod-responsive", testMatch: /responsive[\\/]r(01|09|10|11)[^\\/]*\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...desktop } },
      ]
    : [
        { name: "chromium", testIgnore: [/prod-smoke/, ...WRITES], grepInvert: VISUAL_TAG, use: { ...devices["Desktop Chrome"], ...desktop } },
        { name: "chromium-writes", testMatch: WRITES, workers: 1, dependencies: ["chromium"], use: { ...devices["Desktop Chrome"], ...desktop } },
        // Same browser and window as chromium, and the same baseline folder, so moving the baselines here changes no file.
        {
          name: "visual",
          testMatch: /visual[\\/]pages\.spec\.ts/,
          grep: VISUAL_TAG,
          snapshotPathTemplate: "e2e/visual/__screenshots__/chromium/{platform}/{arg}{ext}",
          use: { ...devices["Desktop Chrome"], ...desktop },
        },
        ...(full
          ? [
              { name: "firefox", testIgnore: [/prod-smoke/, ...CHROMIUM_ONLY], use: { ...devices["Desktop Firefox"], ...desktop } },
              { name: "webkit", testIgnore: [/prod-smoke/, ...CHROMIUM_ONLY], use: { ...devices["Desktop Safari"], ...desktop } },
              { name: "mobile", testIgnore: [/prod-smoke/, ...CHROMIUM_ONLY], use: { ...devices["Pixel 7"] } },
            ]
          : []),
      ],
  webServer: external
    ? undefined
    : {
        command: "npx tsx scripts/e2e-server.ts",
        url: `http://localhost:${port}`,
        // A second local run attaches to the server already on this port instead of starting another Next and Mongo.
        reuseExistingServer: !ci,
        timeout: 240_000,
        // SIGTERM lets e2e-server stop the in-memory database. The default is SIGKILL, which skips that cleanup.
        gracefulShutdown: { signal: "SIGTERM", timeout: 15_000 },
        env: { E2E_PORT: String(port) },
      },
});
