# Hedging Sheet

A desk web app for the five year accelerator hedge. It replicates the accelerator payoff with an option book, each strike a put or a call on the side the payoff needs, prices every leg on the vol surface, solves the Inbuilt, sizes the Day 1 vega hedge, stress-tests margin, and exports the five output sheets to Excel.

Spot, the valuation date and daily volatility load live. Set the inputs, press **Run Simulation**, and the output tabs fill in.

Production: [hedging-sheet.vercel.app](https://hedging-sheet.vercel.app)

## Quick start

```powershell
npm install
copy .env.example .env.local   # then fill in the variables below
npm run dev                    # http://localhost:3005
```

The app runs from the built in seed when the database is unavailable.

## Environment

Names only; values live in `.env.local`, which is git-ignored, and in the Vercel project settings.

| Name | Purpose |
|---|---|
| `MONGODB_URI` | Desk database connection, or use the three below |
| `MONGODB_HOST`, `MONGODB_USER`, `MONGODB_PASSWORD` | Desk database connection in parts |
| `MONGODB_DB` | Database name; previews and development deployments always use their own |
| `DESK_WRITE_KEY` | The Desk Key, the admin secret every save and every cache expiry needs; without it, saving is turned off |
| `DESK_WRITE_LIMIT` | Optional: saves per address per ten minutes, default 20 |
| `NEXT_PUBLIC_E2E` | Test builds only: exposes the last result to the end to end suite. Never set in production |

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on port 3005 |
| `npm run build` and `npm start` | Production build, and serving it on port 3005 |
| `npm run lint` and `npm run typecheck` | Static checks |
| `npm test` | Every Vitest layer, including the golden workbook tests and the property tests |
| `npm run test:ci` | The same Vitest run without the API layer, which is what CI runs |
| `npm run test:full` | Typecheck, lint, every Vitest layer, and Playwright on Chromium at 390, 1024 and 1440 px |
| `npm run test:unit` | Vitest without the golden and API layers |
| `npm run test:golden` | The workbook tie-out G0, the products G1 to G6 and the random product invariants |
| `npm run test:api`, `test:component`, `test:export` | One Vitest layer |
| `npm run test:coverage` | Vitest with coverage: 95% lines and branches on `lib/`, 80% lines overall |
| `npm run verify:mapping` | Every formula cell of the reference workbook has a row in [11 Workbook Mapping](docs/11-workbook-mapping.md) |
| `npm run verify:copy` | Copy rules, capitals and no spreadsheet wording |
| `npm run verify:db` | Read-only check of collections, validators, indexes, invalid documents, orphans and junk; `-- --db hedging_sheet_preview --apply` fixes a preview database, never production |
| `npm run test:e2e` | Playwright on Chromium in mock mode, the specs that save to the test database last, at 390, 1024 and 1440 px. Set `E2E_FULL_WIDTHS=1` for the wider device list. Visual baselines are separate |
| `npm run e2e` | Playwright on Chromium, Firefox, WebKit and Pixel 7 in mock mode |
| `npm run e2e:blank` and `e2e:default` | The Blank Inputs suite B1 to B22 and the Default parity suite D1 to D7 |
| `npm run e2e:copy` | Copy rules and capitalisation on every page in both modes |
| `npm run test:a11y` | axe accessibility checks |
| `npm run test:visual` and `test:visual:update` | Linux screenshot baselines, and rewriting them |
| `npm run test:visual:linux` | Rewrites the Linux baselines with Docker, in the image CI uses |
| `npm run e2e:perf` and `npm run lhci` | Web vitals and Lighthouse budgets |
| `npm run e2e:responsive` | The responsive audit at 390, 1024 and 1440 px. `E2E_FULL_WIDTHS=1` adds the other devices |
| `npm run test:prod` | Five read-only checks against `BASE_URL`: health, the app loads, Run, one Excel download, and a refused write |
| `npm run test:vercel -- --url <url>` | Read only against a deployment: every page and API, then the five checks, the market data, strike and crawl specs, and the responsive audit on every width, with the crawl on three browsers; writes `reports/`. `--smoke` runs only the five checks. Only `hedging-sheet.vercel.app`, its previews and localhost are accepted |
| `npm run test:prod:responsive` | The responsive audit against `BASE_URL` |
| `npm run e2e:server` | The mock-mode server the Playwright suite starts |
| `npm run test:all` | Typecheck, lint, knip, the copy rules, the workbook mapping and audit, then everything `test:local` runs; writes `reports/` |
| `npm run test:local` | A production build with a seeded in-memory Mongo: Vitest with coverage and Playwright on Chromium; writes `reports/` |
| `npm run test:local:full` | The same with Firefox, WebKit, mobile, every width and Lighthouse; CI always runs this |
| `npm run fixtures:workbook` | Freezes the reference workbook's saved values for the golden test |
| `npm run report` | Opens the last Playwright HTML report |
| `npm run fixtures:build` | Rebuilds the generated test fixtures |
| `npm run e2e:local` | Every page and API on a running server; set `BASE_URL` for production |
| `npm run verify` | All verify scripts below |
| `npm run verify:calculations` | Engine invariants on the defaults |
| `npm run verify:pricer` | Every leg against the closed form, parity and analytic delta |
| `npm run verify:exports` | Five sheets, no pivots, Pricer header |
| `npm run verify:vol-upload` | Surface file round trip |
| `npm run verify:edge-cases` | Every popup and its fix |
| `npm run verify:mongo` | Collection counts and sizes, never the connection string |
| `npm run seed:mongo` | Write the built in seed to the database |
| `npm run db:audit` | Read-only database inventory into `reports/db-audit-report.md` |
| `npm run db:cleanup` and `db:cleanup -- --apply` | Dry run of the cleanup, and applying it after a backup to `backups/<date>/` |
| `npm run db:apply-validators` and `db:ensure-indexes` | The `$jsonSchema` validators and the unique indexes; both also run on every Vercel build |
| `npm run cache:clear -- --local`, `--app <url>` or `--vercel` | Clear the local build caches, the app's tagged reads or the Vercel CDN and data cache |
| `npm run bake:vol-surface -- "<file.xlsx>" [YYYY-MM]` | Rebuild the built in seed from a surface file |
| `npm run build:samples` | Rebuild the sample surface file |

## Testing

The tests run without the internet or the desk database. In mock mode, Yahoo answers from a fixed history (Sensex 76,835.78, Nifty 23,500.00), Mongo is an in-memory server seeded from `tests/fixtures`, and the clock is frozen at 28-Oct-2026 10:00 IST.

```powershell
npm run test:full           # typecheck, lint, every Vitest layer, Chromium end to end
npm run test:all            # the whole gate: static checks, coverage, the production build and Playwright, with reports
$env:NEXT_PUBLIC_E2E = "1"; npm run build
$env:E2E_PROD = "1"; npm run e2e:blank   # one suite against the production build
npm run report              # the last Playwright HTML report
```

- **Golden tests** compare 4,497 values the reference workbook saves, cell by cell, price six other products against an independent Black formula and the term sheet payoff, and check 200 random products for each invariant.
- **Vitest** covers the engine, validation, the stage hand-offs, copy rules, components, every API route and the Excel file.
- **Playwright** covers both input modes end to end.
  - The Blank Inputs suite checks every required field, every number field and every output table against `tests/fixtures/table-schema.json`.
  - The crawls check every number on every tab against the result, every button and link, white surfaces, single line cells and the layout at 1440, 1024 and 390 px.
  - The pipeline specs check that no stale result is shown and that everything follows the underlying.
  - `e2e/strikes.spec.ts` and `e2e/strike-matrix.spec.ts` cover the strike rows, each strike's Option Type and Buy Or Sell, and Put and Call runs.
- **Structure and Call tests.** `tests/structure.test.ts` pins the start level, strikes, units and sides; `tests/call.test.ts` checks put-call parity on every leg and that a call strike's futures leg makes the book equal to the all Put book.
- **CI** on a push or pull request to `main` runs one job: typecheck, lint, Vitest (unit, golden and property tests, no coverage upload) and `next build`. It skips pushes that only change `docs/**`, markdown, or screenshots, and it cancels a run that a newer commit has replaced. Playwright, visual baselines and Lighthouse are not part of that job.
- **Production smoke** is five Chromium checks against [hedging-sheet.vercel.app](https://hedging-sheet.vercel.app) after that CI job succeeds on `main`, and opens a GitHub issue when it fails. There is no schedule.
- **Vercel Preview** runs `npm run test:vercel` against a preview when Vercel reports it live. Vercel posts no such events to this repository today, so it does not run until that changes.

### Manual workflows

On GitHub, open **Actions**, choose the workflow, and press **Run workflow**. A failed run keeps its report for 3 days.

| Workflow | What it runs |
|---|---|
| [Full Checks](https://github.com/ShibayanBiswas/hedging-sheet/actions/workflows/full-checks.yml) | `npm run test:all` in the Playwright image, with coverage, knip, the workbook audit and every browser, and `npm run verify:yahoo` against live Yahoo |
| [Playwright](https://github.com/ShibayanBiswas/hedging-sheet/actions/workflows/playwright.yml) | Chromium by default, at 390, 1024 and 1440 px. The form can select every browser, or the full width list (`E2E_FULL_WIDTHS=1` locally) |
| [Visual Baselines](https://github.com/ShibayanBiswas/hedging-sheet/actions/workflows/visual.yml) | The Linux screenshot baselines, in the Playwright image |
| [Lighthouse](https://github.com/ShibayanBiswas/hedging-sheet/actions/workflows/lighthouse.yml) | Desktop and mobile Lighthouse budgets on Inputs and Pricer |
| [Production Smoke](https://github.com/ShibayanBiswas/hedging-sheet/actions/workflows/production-smoke.yml) | The five production checks, also started by hand |

Locally, `npm run test:all` is the whole gate and `npm run test:full` the shorter full check. `npm run test:visual` and `npm run lhci` are the manual visual and Lighthouse commands. `npm run test:e2e` is Chromium only.

See [07 Testing and Debug](docs/07-testing-debug.md) for mock mode, fixtures, page objects, snapshots and traces.

## Architecture

- `lib/engine`: pure TypeScript engine, one function per sheet block, with the sheet cell in a comment above each formula.
- `lib/tables.ts`: every table defined once and rendered both on screen and in Excel.
- `lib/data` and `lib/db`: built in seeds, and the one data access layer for MongoDB.
- `lib/excel`: the Excel export, the surface file and the upload parser.
- `app` and `components`: pages, API routes and UI.
- `tests` and `e2e`: Vitest and Playwright.

## Database

MongoDB holds reference data only: one volatility surface and one set of surface parameters per month, in `vol_surfaces` and `pricing_params`. Inputs, runs, sessions, logs and market data are never stored; a run writes nothing.

- `lib/db` is the only code that touches MongoDB: one cached client, one module per collection, and `schemas.ts` with the Zod schemas and the matching `$jsonSchema` validators the database enforces.
- A unique `monthKey` index per collection, and saves that replace the month, so nothing is ever duplicated.
- Every save needs the Desk Key, is rate limited and size limited, is checked in full first, and is written in one transaction.
- Production uses `hedging_sheet`, previews `hedging_sheet_preview`, and tests an in-memory replica set.
- `GET /api/health` shows the connection, the counts and the latest close date.
- Surface reads are cached under the tag `surface` and expired on every save; daily history is cached for three hours; the live spot is never cached.

See [01 Architecture](docs/01-architecture.md#database), [05 MongoDB and Seed](docs/05-mongodb-and-seed.md) and the inventory `npm run db:audit` writes to `reports/db-audit-report.md`.

## Deploy

Pushing to `main` deploys to Vercel production; each build applies the database indexes and validators first. See [09 Deploy on Vercel](docs/09-vercel-deploy.md).

## Docs

See [docs/README.md](docs/README.md).
