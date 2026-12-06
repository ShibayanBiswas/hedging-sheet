# 08 · Changelog

## Independent Review: Side-Effect-Free Reads, Volatility Guards, Bounded Reference Data

| Area | Change |
|---|---|
| Reads | GET /api/surface, /api/dataset, /api/params and every Run read only. The shared grid is priced as it is; any save writes it into this desk's month document in the same transaction, when that document holds a different one |
| Volatility | A leg, or the hedge option, at 0% or a volatility that is not a number is refused with the position, strike and expiry named and what to check, in place of a Could Not Solve with the wrong advice. A book with no vega needs no hedge: its quantity is 0, never NaN |
| Saved data | Rates are fractions from −50% to 100% (a forward sell rate saved as 5.5 is refused), rate curve points in % from −50 to 100, volatilities above 0% and at most 500%, strike columns rising, and every date a real calendar day |
| Upload | Each rate column is read in one unit from the whole column, so a 1 among % values is 1%, not 100%. The preview lists a rate above 20%, a lone 1 read as 100% and a column mixing units. The parameters save with the surface's own month |
| Market routes | A failed market levels read is never kept at the edge. A live Yahoo range is fetched with no-store, so a mid-session bar is never kept as the close. Volatility and index-at-date take a date in the last ten years, a later one read as today, and repeat a failed answer for a minute instead of asking NSE and Yahoo again |
| Desk Key | Wrong keys and saves are counted apart per address: 20 wrong keys in ten minutes stop every key from that address, while saves with the right key have a limit of their own, 120, so an office behind one address is never shut out by a guesser |
| Title | A tenor under half a year reads in months, or days under a month, never 0 Year, in the title, the Excel and the PDF |
| Cleanup | `lastThursday`, used by tests alone, moves into its test; the margin fraction takes no unused argument; the book is priced once at the spot, with no stress-loop bump left to reset, and `spotBumpAfterStress` leaves the diagnostics |

## A Green Linux Playwright Run, Market Levels Cached At The Edge

| Area | Change |
|---|---|
| Visual baselines | Tagged `@visual` and run in their own `visual` project, with the same browser, window and baseline folder. The chromium project leaves them out in its settings: a command line `--grep-invert` never reached it, because chromium-writes depends on it, so the baselines ran on the plain runner and failed on its fonts, and the 42 write tests were skipped behind them |
| Tab bar | From 1024 px every tab shows at once. Where a font wider than Segoe UI still overflows the bar, as Linux's fallback did by 12 px at 1024, the bar drops its icons; on Windows, where everything fits, nothing changes |
| Market levels | `GET /api/market/levels` is cached at the edge for 30 seconds and served stale for 2 minutes more while it refetches, as Primary and Secondary do, so Yahoo hears from the edge and not from every page view |

## A Page Load Writes The Shared Surface Mirror Only When Its Grid Changed

From the 5 Dec stress test: every load of `GET /api/dataset` could rewrite this desk's month document and expire the cached surface, so writes grew with the number of people on the desk.

| Area | Change |
|---|---|
| Content | `lib/data/load.ts` compares the shared grid with the stored one as content: a field stored as null and one left out are the same, so neither alone starts a write. A read of an unchanged grid never writes |
| Rate | A read writes the mirror at most once in 10 minutes per server instance, and reads that arrive while that write is on its way wait for it instead of writing again |
| Tests | `tests/edge/shared-surface.test.ts`: eight reads at once write once, a read of the grid already mirrored writes nothing, and a grid with no Reference Prices is mirrored once; the database tests forget the instance's memory between cases |

## Payoff Terms In Plain Units, Named By Row Kind, With No Hidden Modes

The owner's request of 1 Dec 2026, with the help and the Guide: Payoff Terms that a newcomer can read and fill from Blank Inputs.

| Area | Change |
|---|---|
| Units | Participation, Slope and Jump are typed and shown in %, 100% for one for one: Participation 100%, Slope 160% and −100%, Jump 24%. The Step's band is the Width, 1.00%. Every cell shows its unit. The field divides by 100 on the way in, so the engine reads the same multiples as before |
| Labels | Five columns, Row, Kind, Range, Amount and Pays, and each cell names its number by the row's kind: a Spread's From, To and Participation, a Slope's From, To or No Limit and Slope, a Step's At, Width and Jump. They are the field names a screen reader hears, the names in corrections and in the engine's row messages, and they fit at 390 px |
| From Coupon | A Spread with no participation of its own took the rest of the Coupon: the engine solves its participation so the payoff at the Spread's top equals the Coupon, (Coupon less what it pays at its From) ÷ its width, for one Spread at most. That was shown as a Calculated chip, switched on by a From Coupon button beside each other Spread. Now the cell itself reads From Coupon beside the participation worked out, Pays is always shown, and one line under the rows reads Rows Pay X · Coupon Y ✓; when they differ, or the top Spread is empty, Fill From Coupon sets it. The engine is unchanged, so the defaults, G0 and workbook 2 keep their Spread set from the Coupon |
| Removed | The Pays chip in the header, merged into the coupon line; the From Coupon button on every Spread and the Calculated chip; the combined headings Lower % · Level %, Upper % · Band and Participation · Slope · Size; the Residual Futures field, now a warning shown only when futures are left over; the long hint under the rows; the hover tips |
| Blank Inputs | `e2e/blank/b25-payoff-from-blank.spec.ts` builds the owner's example and a capital protected call row by row from Blank Inputs, adds, changes, moves and removes rows, fills from the Coupon, checks every kink and runs |
| Exports | The Inputs sheet's payoff table reads From % Or At %, To % Or Width %, and Participation, Slope Or Jump as a %; Pays covers every kind |
| Help and Guide | The Row, Kind, Range, Amount and Pays help, the corrections and the Guide use the new names and units; Residual Futures' help is gone with its field |
| Limits | The Amount help states the one rule Participation, Slope and Jump share, From −10,000% To 10,000%, and every range or message past 999% groups its thousands: at most 1,000%. A row typed in full shows its Pays before the other rows are in |
| Test server | The in-memory Mongo of the e2e server and the database tests may take 60 s to start, as a loaded laptop needs |
| Unchanged | The engine, every output tab and its labels, their Excel and PDF layouts, G0, G1, workbooks 1 to 7 and the regression fixtures. Output tabs keep Spread N Participation Rate and Decay as multiples, as the frozen fixtures read them |

## An "i" On Every Input, And The Guide Rewritten For Everyone

The owner's request of 1 Dec 2026: interactive help on every input for people new to structured products, and a Guide in plain words that looks the part.

| Area | Change |
|---|---|
| Help | `lib/manual/field-help.ts` holds a plain-language entry for every field, column and Reference Price, 64 in all, and a two-line summary for each of the eight steps: What It Is, Example, Typical Value, App Limits, If You Raise Or Lower It, and a Tip where one helps. Limits come from the field's own rule (`helpRange` in `lib/validation/inputRules.ts`) and defaults from `DEFAULT_TERMS` and `DEFAULT_RULES`. The effects on the Inbuilt were checked by moving each input on the default Accelerator |
| Inputs | Every field, every Option Positions and Payoff Terms column and every step header has an "i" (`components/ui/info-popover.tsx`), 73 on the default product, replacing the hover tips; the Reference Prices on Market Data have one each. Keyboard, screen reader and touch behaviour as in 06 · Routes And UI |
| Guide | `lib/manual/content.ts` rewritten newcomer first in five parts: Start Here (What Is A Structured Product?, What Does This Sheet Do?, Your First Product In 5 Steps), The Inputs Step By Step with every field's help, How The Payoff Becomes Options with a picture of the kinks, Worked Examples with five stories and every catalog and reference product, and Reference with a glossary, Questions People Ask, Common Mistakes, What Can And Cannot Be Replicated, the corrections, the checks and the desk rules. The desk's detail sits in For The Desk boxes. Every fact of the old manual is kept, worded to the desk's copy rules, as the Guide now shows in the app |
| Guide PDF | Redrawn: a maroon cover with the wordmark and the default Accelerator's payoff, a contents page whose page numbers are found from the layout, part openers, field cards, callouts named in text, numbered steps, story cards, a chart for every example from `lib/manual/chart.ts`, an outline, and Page x Of y. Helvetica and Times only, readable in black and white |
| Guide page | `/logic-atlas/guide` reads the same sections in the app with Download PDF; the Logic Atlas gains Open Guide, and its download button reads Guide PDF |
| Tests | `tests/unit/manual.test.ts` now also holds the popovers' help to the Guide word for word, every field to an "i", every limit to its rule and all of it to the copy rules; `tests/component/info-popover.test.tsx`; `tests/export/guide-pdf.test.tsx` checks the contents' page numbers; `e2e/info-popovers.spec.ts` and `e2e/guide.spec.ts` |
| Unchanged | The engine, every output tab, their Excel and PDF layouts, G0, G1, workbooks 1 to 7 and the regression fixtures |

## The Reference Price Comes From The Surface, And Nifty Prices The Dividend List As Entered

The owner's two decisions of 30 Nov 2026, replacing the 9-Nov rule that always took the Yahoo closes.

| Area | Change |
|---|---|
| Reference Prices | The Reference Nifty and Sensex Prices are the levels the desk marked the surface at, stored with it from its file or the Surface Parameters editor, for the surface's own month and for a month it is carried into. Only for an index the surface carries none, the Yahoo close on or before the 1st of the surface's own month stands in: shown and priced (`yahooReferencePrices`, `withYahooFallback` in `lib/data/load.ts`), never stored, and stripped from every save and from the mirror into the desk database |
| Surface Parameters | Reference Nifty Price and Reference Sensex Price rows, in their own Surface Reference Prices table under the parameters so neither table scrolls, set the desk month's surface's levels. A change is saved with the surface here and on the Unwinding Calculator's active surface, as an edited grid is; blank is none, and removes the price from both documents. Another month's view shows them as set on the desk month's surface; `/api/params` refuses one for another month |
| Upload | Reads the Surface Parameters sheet's Reference rows as before, or else a strike row's 100% cell: a row labelled Nifty or Sensex for that index, and an unlabelled one, such as a desk workbook's MarketData N2, for the index whose current price it is nearer (a Nifty workbook made from the Sensex one says Sensex throughout, so its words are not trusted). A file without a price keeps the one stored with that month's surface, never a Yahoo close; the preview names each price's source: From The File, Kept From This Month's Stored Surface, or the Yahoo close |
| Market Data | Each Reference Price says where it comes from: a From The Surface chip, or a Yahoo Close chip with the line Yahoo Close On The 1st, No Surface Price. The desk-side override is unchanged on top: Edited chip, the line naming the price beneath and its source, and a reset to it |
| Dividends | A Nifty book no longer scales the dividend list by the Nifty ÷ Sensex Reference Prices: both indices price it as entered, as workbooks 1 to 7, G1 and G0 do. The `dividend-scale` warning of 29 Nov (F4) and the scale argument of `dividendYield` and `dividendSum` are gone. The Reference Price override now moves only the volatilities and the Reference Strikes, never the dividends |
| Live November surface | Both stored November documents, the desk's and the Unwinding Calculator's, carry 23,053.10 and 74,459.53: the Yahoo closes the 9-Nov rule wrote. They now show as From The Surface until the owner sets the marked levels, such as workbook 7's 25,300, in Surface Parameters. Workbook 7's MarketData holds no Sensex level |
| Goldens | G0, G1, workbooks 1 to 7, the product checks and the frozen regression are unchanged at their tolerances: every workbook prices the list unscaled already |
| Tests | `tests/edge/shared-surface.test.ts`: the surface's own prices, the Yahoo close shown and never stored, a carried surface's own month, Surface Parameters saving to both databases and clearing, an upload keeping stored prices and reading MarketData N2. `tests/unit/parse-vol-surface.test.ts` for the strike rows; `tests/unit/vol-surface.test.ts` for the source and the carry; the Reference Price and audit tests for the dividends; `e2e/any-payoff.spec.ts` for the chips |

## Workbook 7: The 25-Nov-2026 Nifty Accelerator 102.5% Rollover, Replayed Cell By Cell

| Area | Change |
|---|---|
| Golden | `tests/golden/wb7-nifty-rollover-25nov.test.ts` prices the workbook on its own MarketData, Pricing Params, spot 25,950, 30-Nov-2026 valuation, seven expiries, typed hedge (25,300 on the third expiry) and typed margin, Summary Q10. 5,037 saved values match to G1's tolerances: every Pricer leg cell, the Summary, Day 1 and the MTM columns that do not follow its typed E column. Start level ROUNDUP(spot + 150, −2) = 26,100, Spread 2 participation 23.625 |
| Inbuilt | The saved 8.8102% is not a goal seek solution: with the sheet's own premium K5 and margin V5 it pays P5 = 102.428%, not the 102.5% Coupon. Macro2's Goal Seek runs with Excel's default Maximum Change of 0.001, and 102.428% is within it, so Goal Seek keeps the Inbuilt it starts from. The Inbuilt that pays the Coupon on the saved pots is 8.7632%, and the engine gives it to 1e-9. With the margin from the engine's own MTM 0% row, which follows Pricer K7 where the workbook's MTM E column is typed from an older run, it is 8.7275% |
| Engine | Unchanged: no formula differs from the workbook's |
| Fixture | `tests/golden/fixtures/wb7-nifty-rollover-25nov.json`, values read with SheetJS from a copy of the workbook; no macro run |

## Backend Audit Fixes: No NaN Run Reported Solved, The Linked Premium Growth Rate, Offset Before Rounding

| Area | Change |
|---|---|
| Goal seek | Brent's method no longer converges on a function that is not finite at either end of its bracket or at the root, and a run is solved only with a finite margin pot and the pots on their target to 1e-9. A Hedge Fair Volatility or a leg volatility of 0 or below, or above 200%, is refused with its own message (`hedge-vol`, `leg-vol`); the Day 1 Vega Hedge field corrects 0 or below back to the surface with a note. A stress move, Shock Sigmas × Daily Volatility × √Shock Days, of 100% or more is named on the Shock Sigmas field and by the engine (`stress-move`), since the stressed spot would be at or below zero |
| Hedge | A hedge option with almost no vega, such as a strike of 1,000 or a 0.3% volatility, gives `hedge-vega` on the Hedge Strike in place of a Could Not Solve that blamed the rates |
| Dividends | A Nifty book on a surface missing a Reference Price warns after the run (`dividend-scale`): without the Sensex price the Sensex dividends price unscaled, without the Nifty price the spot stands in |
| Premium Growth Rate | Linked, as the workbook's Summary C5 = 'Pricing Params'!H69 + 1%: the valuation month's Forward Sell Rate plus the Premium Rate Spread, with an Auto toggle and the Calculated or Edited chip. 6.5% in October 2026, 7.6% from November's 6.6%. The engine's fixture default stays G0's 6.5%, so G0, G1, the workbooks and the regression fixtures are unchanged |
| Start Level | Start Level Offset Applies: After Rounding (as before) or Before Rounding, as workbook 4's ROUNDUP(spot + 150, −2), which its golden now uses, right at any spot: 16,100 at 15,860 |
| Manual | Averaging is the average of the payoffs at the expiries: exact for an average of returns, a strip hedge for a payoff on the average level. The Premium Growth Rate's linked default |
| Tests | `tests/edge/audit-fixes.test.ts` for each case; the WB4 start at 15,860 |

## Branded Downloads: The Anand Rathi Wealth Wordmark In Every PDF And On Every Sheet

| Area | Change |
|---|---|
| PDF | Every tab PDF and the Guide open every page with the real wordmark, `public/brand/arwl-logo.png`, 165 pt wide at its 1280 by 290 proportions, beside the title and subtitle, over a maroon and gold rule, in place of the maroon text band (`lib/pdf/brand.tsx`). The Guide gains a cover page with the wordmark, the title and the contents. The page body and every table are unchanged |
| Excel | Every sheet of the hedging workbook (each tab and Audit) and of the surface file already carried the wordmark; it now sits at its own proportions, 212 by 48 px in place of 210 by 48, with the same three masthead rows, so no cell moves. The sample surface file in `public/samples` carries it on every sheet |
| Source | The browser fetches the PNG once for every download (`fetchBrandLogoBase64`); a PDF without it names the firm in text |
| Tests | `tests/export/branding.test.tsx`: every tab PDF and the Guide hold the 1280 by 290 image on every page, the Guide's cover reads as it should, the text fallback, and every sheet of the workbook, the surface file and the sample has its image. `e2e/branding.spec.ts` checks the same on the built app's downloads |

## Any Payoff In The World: Input Order, A Neutral Name, The Reference Price, The Guide And The Manual

| Area | Change |
|---|---|
| Inputs | The steps run 1 Underlying And Market, 2 Product Terms, 3 Observation Expiries, 4 Option Positions, 5 Payoff Terms, then Rates, Volatility and Margin And Desk Terms. Option Positions and Payoff Terms open together once every expiry is in, so no position yet never holds the rows; Positions From Payoff sits in both cards. The Inputs export, the docs and the tests follow the new numbering |
| Product Name | A free label, Structured Product by default, with nothing naming a sample product: the field's tip and placeholder, the engine's fallback title and the page description |
| Reference Price | Market Data's Reference Nifty and Sensex Prices can be typed over the Yahoo close on or before the 1st. The price is this desk's own: Edited chip, one-click reset, kept with the desk's inputs, priced on a copy of the surface (every leg's volatility and the Nifty dividend scale), recorded as Edited in the Inputs and Audit exports, and never written to the shared surface or any database |
| Logic Atlas | Flows, Insights and Outputs each scroll sideways in their own box when a 20 rem column does not fit, with no clipped content at any width. A Guide button downloads the manual as a PDF, built in the browser |
| Manual | `docs/MANUAL.md`, rendered from `lib/manual/content.ts`, which the Guide PDF also renders; a test keeps them equal. Every field in page order with its meaning, units, range, default and effect; Payoff Terms to positions step by step; free positions; any option structure; corrections, checks and desk rules; what can and cannot be replicated; and worked examples: the six reference workbooks, eleven catalog products and the owner's example, each with its kinks, positions, payoff table and, in the PDF, a sketch. It replaces the Input Parameters Guide and Payoff Terms; the Market Data Parameters Guide moves into 05 MongoDB and Seed |
| Tests | `tests/catalog.test.ts`: 32 products through the rows and positions against their own formulas at every 0.5% from 0% to 300%, rows and book, each priced. `tests/golden/workbook-payoffs.test.ts`: the payoff of G0, G1 and the six workbooks against each Product Description's listed levels and formula, and the workbook's own saved book, with the three agreed exceptions as named cases. `tests/averaging.test.ts`, `tests/owner-example.test.ts`, `tests/unit/reference-price.test.ts`, the manual and Guide tests, and e2e for the order, the Reference Price, the Guide and the Atlas scroll |
| Removed | Stale history docs: `docs/test-runs`, the four sign off rounds, the Round 12 bug log, Project Complete, the Excel Code Audit Verdict, the database audit report and the 10,936 line workbook audit. `db:audit` and `audit:workbook` now write to the git-ignored `reports/` |
| Unchanged | Every output tab, table, Excel and PDF layout and every number: G0, G1, the six workbooks and the regression fixtures are exact |

## Any Size: 120 Expiries, 100 Positions, 100 Payoff Rows, 20 Years

| Area | Change |
|---|---|
| Limits | Any period up to 20 years (Tenor In Days 1 to 7,300, was 3,650), 1 to 120 observation expiries (monthly for ten years, was 10), 1 to 100 option positions (was 20) and up to 100 payoff rows. The older strike fields take any number of spreads (the cap of 6 is gone). Validation, corrections, Bulk Edit pastes, the Add buttons and the counts all follow the new limits (`MAX_EXPIRIES`, `MAX_TENOR_DAYS`, `MAX_POSITIONS`, `MAX_PAYOFF_ROWS`) |
| Inputs | Number Of Expiry Dates is a typed count between its steppers, committed on leaving the field or Enter and clamped to 1 to 120, in place of a dropdown |
| Speed | 100 positions by 120 expiries (12,000 legs) priced in 35 s; now about 1.2 s. The rate curve and the dividends before each expiry are read once per maturity, and the 15 stress moves reprice only each leg's delta, by the same bump. Every number is unchanged: seven books, G0 and G1 among them, compare identical |
| Outputs | A grid wider than 240 columns, such as the Pricer leg grid of a large book, renders the columns in view and scrolls sideways, its note giving the column count. Every page, table and export keeps its structure; the Excel Pricer sheet carries every leg. The PDF prints a grid's first 2,400 columns (40 positions by 60 expiries, about 90 s to build) and its note says the Excel download has the rest: 12,000 legs would take the PDF renderer most of an hour. A PDF of more than 24 tables starts a new page every 3 tables, which took the 40 by 60 Pricer PDF from 24 minutes to 87 s |
| Tests | `tests/unit/limits.test.ts`: each limit and one past it, pastes at the limits, twelve legacy spreads, a 40 position by 60 monthly expiry book over 5 years (finite, on the payoff, goal seek converged, exported), and 100 by 120 within the engine's time limit. `e2e/large-book.spec.ts` builds a large book in Blank Inputs and runs it. G0, G1 and the six workbooks stay exact |

## Any Structured Product: Payoff Terms And Free Option Positions

| Area | Change |
|---|---|
| Model | A product is Payoff Terms, rows of Spread, Slope and Step plus one anchor, and Option Positions, a free list of Puts, Calls or Futures, independent of the rows. One rule sets every quantity: units = slope above − slope below at the strike, on the rupee strikes. It reproduces all 90 legs of G0, G1 and six reference workbooks. See [the Manual](MANUAL.md) |
| Inputs | Product Terms moves up to step 2; Payoff Terms (step 3) and Option Positions (step 4) replace Strikes And Spreads; the Product Payoff / Custom Option Book switch, the templates and the Number Of Spreads are gone. Positions From Payoff fills one Put per kink. Margin And Desk Terms gains the Margin Rule, the Forward Growth Rule and the Rate Cap While Selling Forward |
| Engine | Per-position Bid Or Offer, the Forward Growth Rule, the Margin Rule (MTM 0% row, delta × spot × rate, a fixed share, or a cost), the N2 + 0.5% cap, the Start Level direction and offset, unrounded rupee strikes, Futures positions at the parity value. Every default is today's behaviour; the older strike fields convert to rows (`legacyPayoffRows`) |
| Unchanged | Every output page, table, column and export keeps its structure. G0 and G1 price as before; the regression fixtures are unchanged; Default Values prices the same book as rows |
| Decisions | Products are priced exactly as their payoff rows say, with no product judgement: the Nifty Ranger loses principal above about +117%, as its rows and book do. Below −80% the Range Bound Magnifier's option book is the truth; its workbook formula rising there is a spreadsheet artefact. PIP's premium growth at the NBFC rate is a workbook typo; the app grows premium at the Premium Growth Rate, and the PIP golden test feeds the NBFC rate only to reproduce the saved values |
| Tests | `tests/golden/wb1` to `wb6`, one per workbook: structure, every column, pots and goal seek, and Day 1 where the workbook has it, with each typed or stale value named. `tests/payoff-rows.test.ts`, `tests/unit/positions.test.ts`, the Option Positions component test and `e2e/option-positions.spec.ts`, which builds workbook products by hand |

## Volatility: Fetched Each Day From NSE FOVOLT, For Nifty And Sensex

| Area | Change |
|---|---|
| Source | The daily volatility is NSE Clearing's FOVOLT file, `https://nsearchives.nseindia.com/archives/nsccl/volt/FOVOLT_DDMMYYYY.csv`, one a trading day, published after that day's close: column E, Current Day Underlying Daily Volatility, of the underlying's row; column F, Underlying Annualised Volatility, is E × √365, the Summary I26 rule. Both are fractions. The archive answers a server with a plain user agent and no cookies |
| Sensex | BSE publishes no such file for the index: its derivatives reports have no volatility file, and its Equity Volatility Value file, `/downloads/equity_volatility_DDMMYYYY.csv`, lists listed scrips and Sensex ETFs but no SENSEX row. The FOVOLT file itself carries a SENSEX row, its close the Sensex close of the day, so both underlyings read the same file |
| Walk Back | The latest file on or before the valuation date: a day with no file, a weekend, a holiday or today before its file is out, answers 404 and the day before is read, up to ten days. A timeout, any other error or a page that is not the file stops at once with the reason. One walk serves both underlyings and is cached by date, a day for a past date and half an hour for today; a failure is not cached |
| Inputs | The Volatility card has no History Window and no Compute From History. Daily and Annual fill themselves for the underlying and the valuation date: in Default Values on load and on a new underlying or date, in Blank Inputs once both are set. The chip reads Fetched, or Edited once typed; the line under the fields reads "NSE FOVOLT · 20-Nov-2026", or the reason the fetch failed, with no popup. Reset To Defaults fetches again |
| Fallback | When the file cannot be read, NSE not answering, refusing, sending a page that is not the file or having none in ten days, the figure is FOVOLT's own rule run on the Yahoo closes to the last completed session on or before the date: σ² = 0.995 σ²prev + 0.005 r², r = ln(close ÷ previous close), seeded with the sample variance of the first year of five years of returns. It lands 0.0014 percentage points under NSE's file for NIFTY and SENSEX on 19 and 20-Nov-2026. NSE does not publish how it seeds the rule. The note, the Inputs and Audit sheets and the Logic Atlas name it "FOVOLT Rule On Yahoo Closes · 20-Nov-2026", the chip reads Calculated, and the route returns `source: yahoo-closes` with the reason NSE failed. When both fail, the note gives both reasons and the field is left for typing |
| Late Fills | Only the latest request lands, and never over a volatility typed before or while it was on its way, from either source |
| Exports | Volatility Source on the Inputs and Audit sheets reads the file and its date, or Edited; History Window In Days is gone. The Logic Atlas says the figure was fetched from the NSE FOVOLT file of its date |
| Removed | `/api/market/daily-vol` and `fetchDailyVolatility`, Yahoo's one-year standard deviation. `historyWindowDays` goes from the engine types, the input schema, the defaults and the default inputs fixture; no price moves, only the Audit sheet's input hash code |
| Tests | Parser and walk-back unit tests on the real 19 and 20-Nov-2026 files in `tests/fixtures/volatility`, a component test of the fill, and the API, edge, e2e and export tests on the new route. The mock archive serves a file each weekday before the mock day, its SENSEX row holding the default inputs fixture's volatility, so Default Values prices as before. The Linux visual baselines of the Inputs page need refreshing for the shorter Volatility card |

## Inbuilt Goal Seek: Checked Against Both Reference Workbooks

| Area | Change |
|---|---|
| Finding | The engine's Inbuilt is the workbook's Macro2, Goal Seek P5 = C5 by changing H5, on the same Pricer O5 payout, solved exactly. Both reference workbooks saved a converged Goal Seek: P5 equals the 102.50% coupon to 5e-16. G0, the ₹100 crore Sensex book, matches to ₹0.06. No engine change was needed |
| G1 | The ₹398 gap on the ₹3 crore Nifty rollover (0.013% of the notional) is all margin: its Summary Q10 is typed, 0.31418229, where G0 has ='MTM & Margin req'!K16/-100. That formula divides by a fixed 100, the notional of a ₹100 crore book only; the engine divides by the notional and gets 0.31399 from the live 0% stress row. Its MTM product column is typed too, from another run |
| Tests | G1's 0.1% Inbuilt check becomes exact: with the typed Q10, the engine's figures give the saved H5 to the paisa, and the live margin accounts for the whole gap; F5 and H5 hold to 0.02% |
| Docs | The audit verdict, the calculation logic and the close-out describe the typed margin rather than a stale Goal Seek |

## Surface File: No Deep Column Needed, And A One Point File Keeps The Pricing Params Grid

| Area | Change |
|---|---|
| Upload Surface | A surface file with no Deep column, its expiry dates right before the 55% column, now reads: Deep ₹500 takes each row's 55% volatility, or the lowest column's when there is no 55%, and nothing is reported as adjusted. The November 2026 surface, `Final Surface Nov 26.xlsx`, comes this way: 14 expiries from 23-Nov-2026 to 26-Mar-2031 at 55% to 150%. Before, the column before 55% was taken as Deep and the file was refused with "No expiry rows were found on the Volatility Surface Sheet." Files with a Deep column read as before |
| Bake | `npm run bake:vol-surface` keeps the built in dated Pricing Params grid for a file with one Surface Parameters point or none, setting that point's Volatility Bump and Forward Sell Rate from its month on, as Upload Surface does. Before, the margins went and one row was left. It also prints the number of Pricing Params rows |
| Unchanged | The built in seed is still the reference workbook's MarketData for the goldens. The test fixtures, the mock clock and the visual baselines are unchanged. Production prices on the shared surface, which this commit does not write |
| Tests | Two parser tests for the November layout, at B2 and behind an empty column A, and for a surface with no 55% column. An Upload Surface preview of that layout checks Deep from 55% and the desk's Pricing Params grid kept |

## Inputs: A Bad Entry Is Corrected With A Note, Not Refused

| Area | Change |
|---|---|
| Corrections | A value that breaks a rule is corrected on leaving the field or Enter, to the nearest valid value or its Default Values value, with a note under the field until it is edited again: Decay Reduction Below Floor above the Decay is lowered to the Decay, a strike out of order is clamped one point inside its neighbour and keeps its row's role, a participation that leaves the top spread nothing is lowered to leave it a share, a typed top spread goes back to Calculated, an expiry not after the one before moves to the first expiry after it, a rate is clamped to its range, a decimal in a whole number field is rounded, a sign typo is made positive. Only the field being committed changes. `lib/validation/corrections.ts`; the full list is in the [the Manual](MANUAL.md#corrections-what-a-bad-entry-becomes) |
| Run | Run Simulation corrects whatever is still broken across fields, such as a Buy Or Sell the payoff no longer gives once the terms are in, notes it, and runs. Run is never off for a value it can correct; only empty fields still stop it. Blank Inputs stay blank |
| Popups | "… Reverted", "Please Fix This Input" and "Coupon Not Reachable" no longer open for a typed value. Text that is no number or date still reverts with a popup |
| Tests | Unit tests for every rule with fast-check over every number field and strike, component tests for the notes, B24 for Blank Inputs group by group, `e2e/auto-correct.spec.ts` for Default Values, the Custom Option Book, mode switches and a reload. B3 to B10, B23, S6, the strike side matrix, round 11 and the Default Values invalid cases now expect the correction instead of a popup or a block |

## Inputs: A Late Close Never Overwrites A Typed Value

| Area | Change |
|---|---|
| Late Fills | The close and the volatility history fill only what nobody typed while they were on their way: a Valuation Date, Spot or volatility typed before a slow answer lands stays, and one nobody typed still fills. In `next dev` the doubled mount request used to reset the Valuation Date mid-typing, and one slow answer could do the same on the built app |
| Tests | `e2e/late-fill.spec.ts` holds the close and the history back at the test server and types before they land |

## Market Data: Reference Prices From The 1st, No Coverage Popup, The Forward Sell Rate In The Docs

| Area | Change |
|---|---|
| Reference Prices | The Reference Nifty and Sensex Prices are always the Yahoo closes on or before the 1st of the current month, for an uploaded surface as for a carried one; the surface's own prices stand only when Yahoo returns none. The Unwinding Calculator and Swap Product read them the same way |
| Price Date | A close on or before a date now carries the India date of the session it came from: 1-Nov-2026 is a Sunday, so its close is dated 30-Oct-2026 |
| Surface Coverage | Expiries before the surface's first row or after its last no longer open the Expiries Beyond The Surface popup, which every default run raised on the shared surface. The Pricer says so above its Leg Grid, beside the volatilities |
| Pricer | In Custom Option Book the page subtitle speaks of the legs and the notional, not the target payout |
| Docs | The Forward Sell Rate is the valuation month's row of this desk's Pricing Params grid, which Market Data shows: 5.50% for a November 2026 valuation on the built in grid. The 6.50% and 6.60% quoted before came from a November document since removed and from the Unwinding Calculator's file, which this desk does not read for it |
| Tests | The shared surface tests expect Yahoo's 1-Oct closes as the Reference Prices; the no-write test reads once first, since the first read after an upload mirrors the month with them; B5.3 checks the Pricer note and no popup; the popup's two Linux baselines are gone |

## Expiries: Monthly From First Expiry

| Area | Change |
|---|---|
| Expiries | Monthly From First Expiry sits beside Quarterly From First Expiry and fills every expiry one month after the one before, each the last Thursday for Sensex or the last Tuesday for Nifty of its month. Both use `expiriesEvery` in `lib/engine/schedule.ts`; `quarterlyExpiries` is that helper at three months and gives the same dates as before |
| Number Of Expiry Dates | Raising the count continues the new rows a month apart when the last two dates are a month apart, so rows added after Monthly stay monthly; otherwise three months apart, as before |
| Tests | Unit tests for both steps, both underlyings and the year end; B5.6 fills monthly and adds rows; the Expiries header actions are checked at 390, 414, 768, 1024, 1280 and 1440 px |
| Visual | The Inputs baselines at 390 and 768 px in both modes are rewritten: the three Expiries actions take one more header row there. Every other baseline is unchanged |

## SP Workstation: The Calendar Button Opens Inside The Frame

| Area | Change |
|---|---|
| Dates | The calendar button on the Valuation Date and every expiry opened the browser's own date picker through `showPicker()`, which Chrome refuses with a SecurityError in a frame from another origin, so inside SP Workstation the button did nothing. It now opens the desk's own calendar, `components/ui/calendar-popover.tsx`: the same look in every browser, framed or not, with month and year navigation, the keyboard, today and the field's date marked, and placed below or above its field inside the window, at 390 px and in a short frame too. A pick commits as before, so snapping, the Reverted popups and the status chips are unchanged. The hidden native date field is gone |
| Tests | `tests/component/calendar-popover.test.tsx`; `e2e/calendar-embed.spec.ts` frames the app from another origin and picks dates in Blank Inputs on Chromium, Firefox and WebKit |

## Workbook Parity: Default Expiries Drop The Half Day

| Area | Change |
|---|---|
| Expiries | A default expiry is the last expiry weekday of the month that valuation date + FLOOR(month × 30.5) days falls in, as Excel reads Summary H4 = H2 + 41 × 30.5; rounding the half day up moved 84 of the 1,096 valuation dates in 2026 to 2028 into the next month. For 28-Oct-2026 the Sensex defaults are now 28-Mar-2030, 25-Jul-2030, 26-Sep-2030, 26-Dec-2030, 24-Apr-2031 and 31-Jul-2031, so the hedge expiry is 26-Sep-2030; the workbook's own 04-Aug-2026 dates are unchanged. Mock fixtures regenerated |

## Final Sign Off: Full Local Run, Linux Baselines, Fixes Found By The Tests

| Area | Change |
|---|---|
| Button Hover | Hover only scales a button and no longer lifts it. In Safari, a lift moved the button's edge off a resting pointer, and the button then flickered between hovered and not, so it could not be clicked |
| Test Server | `scripts/e2e-server.ts` clears `.next/cache/fetch-cache` at start, so a surface parameter saved in an earlier run cannot price the next one |
| Test Runner | `E2E_PORT` moves `test:all`, `test:local` and Lighthouse off port 3000 when another app holds it. Playwright also writes `results.json`, which keeps skip reasons and measured numbers |
| Tests | D3 and D4 now run on chromium-writes; before, they ran on no project. A Chrome performance trace of a run checks for long tasks. A hover regression test. Fixes for Firefox's 1 px segment border, phone surface dates, WebKit's mixed content frame and its cancelled fetches |
| Visual | 98 Linux baselines: every tab at 390, 768, 1440 and 1920 in both modes as whole pages, 13 popups and toasts at 390 and 1440, and the Not Run and Inputs Changed states |
| Evidence | Every run's summary and totals were in `docs/test-runs` and Sign Off · Final, removed on 29 Nov 2026; git history keeps them |

## Final Round: Inputs Layout Rework, Single Calculated Tag, Output Tabs Kept As Before

| Area | Change |
|---|---|
| Inputs | Every group is one full-width card, stacked in fill order. Fields stretch to fill every row, the last row too. Rates, Product Terms and Volatility each fit one row at 1440 px. Headers are one line. This replaces the two column layout and the 4, 3, 2, 1 grid of Round 11 |
| Expiries | A grid of compact cards with a role chip, the selector first and Hedge Option Expiry last |
| Strikes And Spreads | Two full-width tables with one segmented toggle per choice and rows of about 40 px; below 700 px they scroll inside their own box. "-" placeholders in Blank Inputs, and one slim row until a count is picked |
| Dates | Every date field reads 31-Oct-2026, with a calendar button and keyboard entry in the desk or numeric forms. The native date field could not show that format |
| Status Chips | One per card. This supersedes the Round 11 tag on both Daily and Annual Volatility |
| Grouping | One international style, 102,202 and 74,151.04, on screen, in the PDF and in Excel, where Round 11 mixed Indian and international grouping. Fields group once they lose focus |
| Blank Inputs | Locked groups collapse to a slim header until they open |
| Run Bar | Edge to edge, resting on the footer, with the status chip on the right |
| Market Data | The surface buttons are back on their own row under the heading text, undoing the Round 11 compaction. Every other output tab kept its structure |

## Round 12: Logic Atlas Rebuild, Edge Cases And Full Automation Testing

| Area | Change |
|---|---|
| Logic Atlas | The Formulas section and the Debug Drawer are gone. Three sections as in the Primary SP Dashboard: Flows, 13 connected stage cards with type chips, live descriptions, Uses and Feeds links, rules and Last Run values; Insights from the run; Outputs, one card per result tab. Status chip: Waiting For Run Simulation, Last Run with the IST time, or Inputs Changed · Run Again. The Excel and PDF exports follow |
| Goal Seek | A goal seek that does not converge, or whose Inbuilt lies outside -100% to 100% of the notional, stops with a Could Not Solve popup and the reason. Rates near 100% used to report an absurd result as solved |
| Run | One run at a time: clicks while running are ignored. The run prices the inputs as they stand when it finishes. A failed dataset refresh prices on the loaded surface and says so |
| Market Data | Every Yahoo request times out after 8 seconds and moves on to the next host |
| Uploads | A volatility cell that is text, empty, 0 or negative is refused, naming the expiry and the strike; before, it was read as 0% |
| Inputs | Annual Volatility has its own range, the Daily range times the square root of 365. A new underlying resets a typed hedge strike to the new index's rule |
| Surface | Expiries before the first surface row are flagged as well as those after the last |
| Product Description | The weighted compounding rates show "-" when there is no NBFC and no margin money, rather than NaN |
| Validation | The spread-order and floor-level checks are gone: strictly descending strikes already guarantee both |
| Tests | Named edge case tests in `tests/edge` and `e2e/edge-cases.spec.ts`; golden books for one Call, 1 × 1 × 1 and the maximum 10 expiries × 6 spreads × 10 strikes; 95% lines and branches on `lib/`, enforced; a crawler on Chromium, Firefox and WebKit at 1440, 1280, 1024, 768, 414 and 390 px with no console error and no failed request; visual difference at most 0.1%; Lighthouse Performance 85 and Accessibility 95; Run under 2 s |
| Commands | `test:all`, `test:local` and `test:vercel -- --url`, each writing `reports/<run>-<timestamp>/` with `summary.md`; `verify:yahoo` against live Yahoo |
| Section Tabs | From 1024 to 1359 px the tabs use caption size, 4 px padding and a 16 px icon, so every tab stays on one line when Segoe UI falls back to a wider face |
| CI | A push to main runs one job: typecheck, lint, Vitest without coverage, and the build. `full-checks.yml` (`test:all`, live Yahoo), Playwright, visual baselines and Lighthouse are manual. `vercel-preview.yml` tests each preview; `production-smoke.yml` is five checks after that job succeeds, with an issue on failure and no schedule |
| Debugging | `?trace=1` prints the pipeline to the console in development; the Round 12 bug log (removed 29 Nov 2026, in git history) |

## Round 11: Workbook Fidelity, Dynamic Inputs, Layout And Exports

| Area | Change |
|---|---|
| Workbook Audit | `scripts/audit-workbook.ts` checks every non-empty cell of the nine sheets and wrote `docs/workbook-audit.md` (now `reports/workbook-audit.md`, git-ignored): 10,802 cells, 7,221 Match, 6 Mismatch Fixed, 3,575 Not Applicable with a reason, 0 Mismatch. `npm run audit:workbook` fails on a Mismatch or an unmapped cell |
| Expiries | Typed dates, 1 to 10, each moved to the last Thursday (Sensex) or Tuesday (Nifty) of its month with a note. No holiday adjustment, as the workbook has none. Default Values reproduce the workbook's C12 to H12 for 04-Aug-2026 |
| Hedge Strike | Auto from spot: Sensex × 1.006, Nifty + 150, rounded up to the next 100; a typed one must be a multiple of 100 |
| Inputs | Seven numbered groups in a compact 4, 3, 2, 1 column grid with gating, count pickers, Bulk Edit paste with live checks, field checks that revert an invalid value with a popup, and a Run check whose problems link to their fields. Spreads drive the strikes, n + 4, and each strike shows its units |
| Volatility | Daily and Annual share one tag, Calculated or Edited |
| Header And Footer | One header row from 1024 px with a slim tab row, at most 140 px on desktop and 120 px on phones. The footer grid puts each label beside its value; Desk Clock reads 30-Oct-2026 · 12:11:30 pm IST |
| Toast | Simulation Completed, bottom right 24 px in, at most 360 px wide, above the Run bar; across the bottom on phones |
| Market Data | Toolbar right-aligned in the heading row; Deep shows the 55% strike; Surface Parameters stacked; Headline one pair a row on phones |
| Tables | One sans font in every table; single-line rows at most 44 px |
| Logic Atlas | A Pipeline table, one row per stage from Inputs to Payoff, with the last run's value |
| Exports | Download PDF on every tab, the whole page, landscape A4 with repeated headers and numbered pages. Excel has one sheet per tab in tab order plus Audit, no frozen panes, no filters, gridlines off |
| CI | Production Smoke runs after each successful Vercel production deployment; knip fails the build on unused files or exports |

## Round 11 (Earlier): Fewer Columns And Tables On Market Data

| Area | Change |
|---|---|
| Columns | Used In is gone from Surface Parameters; Linked To Premium Growth Rate and Rate Used % are gone from Rate Curve Points. The Premium Growth Rate Link row still sets the link |
| Tables | Pricing Parameters By Expiry, the forward grid, Rate Curve As Read and Implied Dividends are gone from Market Data, with their footnotes and Show History buttons |
| Engine | Unchanged: the forward grid, the rate curve and the dividends still price every leg, and the frozen regression and table schema regenerate identically. The forward grid now keeps one row per date, the first; the built in surface repeated 25-Mar-2027 with the same values |
| Surface file | Download Current Surface still writes the forward grid, the Rate Curve with its linked flags and the Dividends sheets, so a downloaded file uploads back without losing pricing data |
| Tests | `tests/unit/forward-grid.test.ts`, `tests/copy/removed-display.test.ts` and `e2e/removed-display.spec.ts` |

## Round 10: Mapping, Golden Tests, Crawls And Sign Off

| Area | Change |
|---|---|
| Strikes | Each strike takes its own Option Type and Buy Or Sell. A strike on the wrong side shows "This Strike Must Be A Buy To Give The Product Payoff" under it and turns Run off. A call strike carries a futures leg worth contracts × discount × (forward − strike), so every total equals the all Put book; Summary shows the Futures Adjustment For Call Strikes row in crore. Spreads keep Buy Level, Sell Level and Participation only. Strikes can be added at any level between the target and protection, and spread strikes removed |
| Limits | Up to 12 expiries. A protection of 0% is allowed, for a product with no protection |
| Warnings | `loss-cap` when the decayed loss reaches 100% before a 90% fall |
| Surfaces | Plain white everywhere, no dark theme; controls carry a faint neutral fill with a 1 px border; Run Simulation keeps a maroon border |
| Numbers | At most 3 decimals on screen and in every Excel number format |
| Tables | One line per cell, no pinned column, long tables scroll in a box of at most min(70vh, 40rem) with a sticky header; "Total Margin In Crore" with a tooltip |
| Expiries | The hedge expiry reads "Observation And Hedge Option Expiry", and follows the chosen Option Expiry |
| Footer And Inputs | The footer fills the width; the gap above the footer is at most 24 px |
| Market Data | Deep is the 55% column everywhere and reads "Deep" |
| Logic Atlas | No primitives table; insights and outputs from the last run; a Debug Drawer with stage timings, the input hash and Copy JSON; never shows a run made with other inputs |
| Stale Results | Download Excel is off while the inputs differ from the last run |
| Copy | No wording about the spreadsheet the app replaced; `lib/workbook` is now `lib/excel`; underlying names come from `lib/underlyings.ts` |
| API | `daily-vol` refuses an unknown underlying with 400 |
| Tests | Golden G0 to G6 and fast-check invariants, the workbook mapping check, the stage spy test, API contracts for every route, the number, button and layout crawls, the pipeline specs and the strike matrix |
| Housekeeping | Linux only visual baselines, 24 files; build and test output ignored by git; package scripts renamed to `test:*` and `verify:*` |

See [13 Bug Log](13-bug-log.md) for every defect and its regression test.

## Round 9: Strikes, Spreads, Per Spread Option Type, Call Logic, Tables And Glass Buttons

| ID | Before | After |
|---|---|---|
| SK1 | Strike and expiry cards in a grid, not full width | One full-width row per strike and per expiry, at least 95% of the panel at 1440 and 390 px |
| SK2 | Strike % only; the rupee level not shown | Strike % and an editable Strike Level in rupees per row; a typed level sets % = level ÷ start × 100 to 4 decimals; % stays the source, so levels move with the spot and the underlying; "-" with no spot |
| SK3 | Role labels, Units and Buy or Sell chips, "Units are the change in slope…", the outflow step and ROUNDUP hints, "Spread 1 · Strike 3 To Strike 2", the Maturity Date chip | All removed; units stay in the Pricer; Floor Units is now Decay Reduction Below Floor |
| SK4 | Participation 12 gave "Maximum Upside 135.76%" with no error | Inline error under the field, "The Spreads Pay 122.00%, Above The Coupon Of 102.50%" on the fixture, Run disabled, no popup |
| SK5 | Call reused the put units: Inbuilt −75.39%, Premium −₹ 39.25 Cr, NBFC ₹ 142.81 Cr, Delta 10,047 against the put book's 8.65%, ₹ 51.44 Cr, ₹ 56.46 Cr and 17,822 | Each spread takes Put or Call. A call spread buys u calls at its Buy Level and sells u at its Sell Level with no cash term; the downside and the Day 1 Vega Hedge stay puts. The book matches the payoff table within 1e-15 for every mix |
| SK6 | `col-pinned` sticky first columns in every table | No pinned column anywhere; only the header row is sticky; every table scrolls inside its own box |
| SK7 | Download Excel: a solid gold gradient from rgb 217 163 59, at opacity 0.5 when off. Active nav pill: a gradient from gold at 0.18 alpha to white. Search: solid white. Selects: a gradient from rgba 255 252 245 0.95 to white | Glass: gold fill at 0.14 alpha, 0.26 on hover, 0.34 pressed (0.16, 0.28, 0.36 in dark), a 0.35 gold border (0.4 in dark), text #5a1420 (#f3e6c4 in dark), blur 10 px with 140% saturation, a 2 px gold focus ring, scale 0.98 when pressed, opacity 0.5 when off |

### Call spreads

- **Equivalence.** Put-call parity holds on every leg, and a call book has the same delta and vega as the put book. Premium differs by the call spreads' payout discounted at the options' own rates, and Premium plus that discounted payout matches the put book exactly.
- **Inbuilt.** The option legs settle at the observation expiries, 3.4 to 4.6 years out, while the pots grow premium at the Premium Growth Rate to maturity, 5.3 years out. A call spread pays its part of the coupon at expiry instead of from the pots, so the Inbuilt moves by payout × (1 − discount factor × premium growth) ÷ NBFC growth. On the fixture that is 8.38% for all Put and 3.35% for all Call. The tests assert this formula within 1e-6, not the 0.25% in the brief, as agreed.

### Reduced motion

- **Hidden pages.** With the system set to reduce motion, the page wrapper kept the server's hidden start, opacity 0, so every Inputs and output section was invisible in production. It now always renders the motion wrapper and jumps to the end state; S14 checks every section is visible.

### Tables and buttons

- **Tables.** Copied from the Primary SP Dashboard DataTable: a `data-table-premium-wrap` box at most min(72 dvh, 780 px), headers 11 px bold upper case with 0.18 em tracking and 14 by 20 px padding, cells 14 px with 12 by 20 px padding, rows white and rgba 250 248 243 0.65, a gold hover and a thin gold scrollbar.
- **Run Simulation.** A maroon to gold glass at 0.55 and 0.45, 0.7 and 0.6 on hover, with a 0.5 gold border and a larger shadow. White text on that glass over the light page measures about 2 to 1, so the light theme keeps the glass text colour and only the dark theme uses white, to hold 4.5 to 1.

## Round 8: Market Data

Before: production on 28 Oct 2026. After: the mock server on the same data, Chromium at 1440 by 900, 1024 by 768 and 390 by 844, light and dark.

| ID | Before | After |
|---|---|---|
| MD1 | Cards 20 px, 16 px on phones; cells 12 by 20 px; rows 45 px; page 3483 px at 1440 and 4184 px at 390 | Cards 16 px, 12 px on phones; cells 8 by 12 px; grid rows 32 px, table rows 36 px; gaps 16 px; page 3290 px at 1440 and 4152 px at 390 |
| MD2 | Buttons 44, 46, 38 and 52 px in one row; Edit Surface stacked; remove buttons 36 by 48 px with no name | Every toolbar and section button 44 px with the icon beside the text; remove buttons 44 by 44 px named "Remove Tenor 1 Years" |
| MD3 | Upper case labels with 2.5 px spacing, wrapping to 30 px; one column; 1104 px tall at 390 | Title Case labels at the table size, normal spacing, one line; parameters and rate curve side by side from 1024 px; values to 2 decimals |
| MD4 | Rate curve cells 1 px padding, inputs 260 px wide, silver gradient inputs in dark | Cells 8 by 12 px, inputs 112 px, sticky header; dark inputs are flat dark boxes with light text, contrast above 4.5 to 1 |
| MD5 | One row of 8 columns, 1223 px wide: 917 px visible at 1024, 307 px at 390 | Pairs table: 4 pairs a row from 1024 px, 2 below; 1340 of 1340 px visible at 1440, 940 of 940 at 1024, 330 of 330 at 390 |
| MD6 | "Source Desk Database" three times | Once, in the Headline |
| MD7 | Grid 2160 px wide; pinned column about 134 px of 307 px on a phone | Grid 1849 px wide in a 26 rem box; pinned column 57 px on a phone with dates as "Dec 26"; header and column hold within 2 px after scrolling 400 across and 300 down |
| MD8 | First header "Strike Change" over dates and strike rows | First column "Expiry"; strike rows under "Reference Strikes", volatilities under "Volatility By Expiry" |
| MD9 | Deep strike hardcoded 500 for one underlying | Nifty and Sensex rows read the Deep strike from the surface, or "-" |
| MD10 | No unit on volatilities; "Vols are in percent points" | "Volatility %" group header; subtitle "Volatility In %" |
| MD11 | Gold then maroon bands from alpha 0.08 to 0.40, with row striping | One sequential scale from alpha 0.05 to 0.45, maroon in light and gold in dark, with a Low and High legend; no striping |
| MD12 | Indian grouping beside plain grouping | Indian grouping and tabular figures in every cell |
| MD13 | 378 inputs of 80 px, rows 51 px; text ignored; zero and negatives accepted | Inputs 72 px in 4 by 8 px cells; each cell checked as typed, red border and a count; Save off until every cell is valid |
| MD14 | Blocking alerts after a save or a local save | A toast and a status row: "Saved To Desk Database" or "Applied For This Session" |
| MD15 | Edit, upload and download split between two places | One toolbar above the grid, as in the Unwinding Calculator: Edit Surface, Upload Surface, Download Current Surface, Download Sample, Reload From Desk Database |
| MD16 | 4.5 megabytes in the browser, 8 on the server | One shared 4.5 megabyte limit in `lib/upload-limits.ts` |
| MD17 | Extension and type checked by the file picker only | The server checks the name and the file signature |
| MD18 | No secret and no rate limit on writes; no preview | Desk Key and rate limit on every write, Round 7; uploads now show a preview table and grid and write only on Confirm Upload |
| MD19 | Blocking "Upload Complete" alert | A toast and a status row with the file, expiry rows, strike columns and time |
| MD20 | Reload with no feedback; no Fetched At | Fetched At in the Headline; Reload spins and reports in the status row |
| MD21 | About 124 and 120 rows from 2020 and 2019 in 520 px boxes | 56 and 34 rows from 29-Oct-2026 and 31-Oct-2026 in 22 rem boxes; Show History lists every row |
| MD22 | Dates right aligned | Dates left aligned in every table on every page, numbers right aligned |
| MD23 | "Pricing Params", "Upload Vol Surface", "Vol Surface sheet", "Rate In Percent", "Rate Used" to 3 decimals | "Pricing Parameters By Expiry", "Upload Surface", "Volatility Surface Sheet", "Rate %", "Rate Used %" to 2 decimals |
| MD24 | "Simulation not run" | "Simulation Not Run" |
| MD25 | Headers only with no surface | One empty row, eight skeleton rows while loading, an inline error row |
| MD26 | Sections invisible until scrolled into view; with reduced motion, a direct load left them invisible | Sections and tables animate on mount and are visible at once with reduced motion |
| MD27 | Summation icon on Compute From History | Text only, in the standard button style |
| MD28 | "Sigmas", "Days" and "Times" after Shock Sigmas, Shock Days and Volatility Multiplier | Plain numbers; the same for Decay, Tenor In Days and Notional In Crore, whose labels already name the unit |

### Decisions

- **Button name.** "Reload From Desk Database" keeps the four words the brief names; the responsive audit lists it as the one exception to the three word rule.
- **Header upload.** The header Upload Surface button opens Market Data, where the preview and the outcome show.
- **Admin secret.** The Desk Key from Round 7, `DESK_WRITE_KEY`, is the server-side secret; it is set on Vercel for production and preview.

### Tests

`e2e/market-data.spec.ts` checks every finding at the three widths in both themes. It is read-only, so it also runs against production in the `prod` project.

## Round 7

### Database audit and cleanup

- `scripts/db-audit.ts` writes a read-only inventory to `reports/db-audit-report.md`: counts, sizes, indexes, a masked sample, schema variations, duplicates, orphans, test documents, empty keys, expired months and collections the code no longer uses.
- `scripts/db-cleanup.ts` is a dry run by default. With `--apply` it backs every affected collection up to the git-ignored `backups/<date>/` as Extended JSON, checks the backup, then applies.
- **Applied on `hedging_sheet`:**
  - deleted the legacy parameters document, which had no month and an old dated rate curve;
  - dropped `upload_logs`, 3 log entries;
  - removed the old `isActive` and `key` flags;
  - dropped the leftover test database `hedging_sheet_e2e`, 21 documents.
- **Kept:** the August 2026 surface and the October 2026 surface parameters. Before, there were 6 documents in 3 collections, plus 21 in a test database; after, 2 documents in 2 collections.

### Database design

- **One data access layer in `lib/db`:**
  - `client.ts` keeps one cached client with pool and timeout limits;
  - `vol-surfaces.ts` and `pricing-params.ts` are the only modules that touch a collection;
  - `schemas.ts` holds the Zod schemas and the matching `$jsonSchema` validators;
  - `setup.ts` holds the indexes and validators;
  - `config.ts` keeps previews, development deployments and tests off the production database name.
- **Validators:** strict `$jsonSchema` validators and unique `monthKey` indexes, applied by `db-apply-validators`, `db-ensure-indexes` and on every Vercel build through `vercel-build`.
- **Whole writes:** every save is checked in full before writing, then the surface and parameters are replaced in one transaction. A missing volatility row used to be filled with zeros; now it is refused.
- **Desk Key:** saves need a Desk Key set on the server as `DESK_WRITE_KEY`, typed once per page load into a popup and held in memory only. Saves are rate limited, bodies are capped, and uploads must be Excel workbooks by name and content.
- **No logs:** upload logs are no longer written.
- **Health:** `GET /api/health` reports the connection, counts and the latest close date, without secrets.
- **Tests:** the API tests and the mock server run on an in-memory replica set with the production validators. `tests/api/database.test.ts` proves rejection of bad documents, no duplicates, no writes from a run, write protection and database separation.

### Caching

- **Daily history:** cached for three hours under `history` tags.
- **Surface and parameters:** cached under the `surface` tag, which every save expires at once.
- **Static assets:** brand images are immutable for a year.
- **Clearing:** `npm run cache:clear` clears the local, app and Vercel caches. The policy is in [01 Architecture](01-architecture.md#caching).

### Environment

- **Previews:** set to `MONGODB_DB=hedging_sheet_preview`.
- **Desk Keys:** production and previews each have their own `DESK_WRITE_KEY`.
- **Secrets:** a scan of the whole git history found no committed secrets; `.env.example` holds placeholders only.

## Round 6

### Sizes and layout

- **Design tokens.** One type, icon and spacing scale in `app/globals.css` and `tailwind.config.ts`. Font sizes use `clamp()` between 320 px and 2560 px. Tailwind's own font sizes and off-scale spacing are removed from the theme, so a stray class produces no CSS, and `tests/unit/design-tokens.test.ts` keeps them out of the source.
- **Inputs.** Fields sit in a grid of one to four columns, with the label above the box. Input and button rows wrap on narrow screens.
- **Tables.** Wrapped, balanced headers; numbers that never wrap; scroll shadows; a pinned first column. Item and value tables split into two or three column pairs on wide screens.
- **Shell.** The tab bar scrolls below 1024 px. Popups become bottom sheets on phones, the footer keeps two lines on phones, and the Run Simulation bar respects the phone safe area. Every `vh` is now `dvh`.
- **Sticky fix.** The page wrapper used `overflow-x: hidden`, which turned it into a scroll container, so neither the header nor the Run Simulation bar ever stuck. It now uses `overflow-x: clip`.
- **Short labels.** The margin tab reads Mark To Market, the popup action reads Go To Field, and the blank-mode volatility button reads Compute Volatility.
- **Excel.** Long text cells wrap, and the row height grows to fit them.
- **Accessibility.** The Search button's name now includes its visible text.

### Rendering

Every page now renders per request through `connection()` in `app/layout.tsx`. Inputs opens on today's date in India, so a page prerendered at build time carried the deploy date. On every later day, React reported a hydration mismatch, error 418, and rebuilt the page in the browser.

### Removed

About 320 CSS rules that no page used, which halved `app/globals.css`.

### Tests

`e2e/responsive` holds R1 to R11 on 12 viewports, with `npm run e2e:responsive` and `npm run e2e:responsive:update`. R1 to R7, R9, R10 and R11 run in the Chromium shards, and the R8 screenshots run in the visual job.

### Decisions

- **Tab bar below 1024 px.** It scrolls sideways with faded edges rather than opening a sheet menu, which keeps the sliding active pill on every screen.
- **Footer.** It sits at the end of the page rather than staying pinned, so it never covers content. R9 checks that it is fully visible and uncovered there.
- **Buttons.** Compact header buttons use the Caption size and every other button uses Body; both are on the scale.

## Round 5

### Test suites

- **Blank Inputs suite, `e2e/blank`.** B1 to B22, one named test per case and table-driven where the list is long.
  - The required-field and invalid-value cases are generated from `requiredFields` and `numberFieldRules` in `lib/inputs/validate.ts`, so no field is skipped.
  - The engine-level parts sit in `tests/unit/validate.test.ts`.
- **Default parity suite, `e2e/default`.** D1 to D7, plus the market data flows. Market status for pre-open, open, closed and holiday is unit-tested in `tests/unit/market-status.test.ts`.
- **Copy rules.** `lib/format/copy-rules.ts` holds the rules. They are checked by a unit test on every label constant and by `e2e/copy-rules.spec.ts` on every page in both modes.
- **Fixtures.** Two are generated from the engine exactly as the app computes it in mock mode:
  - `table-schema.json`;
  - the `mock` section of `regression-expected.json`, whose workbook tie-out part is unchanged.

### App

- **Cell keys.** Every table cell carries `data-cell` and its raw `data-value`, so tests compare numbers exactly, not as rounded text.
- **Coupon Not Reachable.** An unreachable coupon is reported on the Coupon field, with its own popup title and a suggestion.
- **Focus.** Popups take focus and give it back when they close. Arrow keys move through the mode switch and the section tabs. Keyboard focus is always visible.
- **Volatility Bump fix.** Pricer legs now read the Volatility Bump of their expiry from Pricing Params, as Pricer row 33 does. Before, the Surface Parameters edit never reached the prices. The unused `volBump` input is removed.
- **Overridden badge.** A typed daily volatility shows Overridden in both modes.
- **Copy.** Shortforms are spelled out: FORECAST, MTM, MB and ROUNDUP.

### Cleanup

`knip`, `ts-prune` and `depcheck` now report nothing unused.

| Removed | What |
|---|---|
| `e2e/blank-mode.spec.ts` | Replaced by the B1 to B22 suite. `e2e/default-mode.spec.ts` moved to `e2e/default/`. |
| `components/ui/page-motion.tsx` | `MotionBand`, `Stagger`, `StaggerItem`, `MotionPanelShell`, unused |
| `lib/motion.ts` | `bandEnter`, `staggerContainer`, `staggerItem`, `panelHover`, `softPulse`, `fadeScale`, `valuePop`, unused |
| `lib/workbook/export-theme.ts` | `PDF_THEME`, `excelBox`, `excelGoldBox`, `addExcelKpiTiles`, from the card rails the tables replaced |
| `lib/workbook/excel-cells.ts` | `writeExcelCell` and `ExcelCell`, only used by the KPI tiles |
| `components/ui/fields.tsx` | `IssueList`, unused |
| `lib/engine/dates.ts` | `lastWeekdayOfMonthAfter`, `monthsBetween`, from the old expiry rule |
| `lib/format.ts` | `rupeeText` and the `formatDate` re-export |
| `lib/db/mongo-config.ts` | `isMongoConfigured`, unused |
| `lib/engine` | The `volBump` input field |
| npm packages | `clsx`, `tailwind-merge`, `date-fns`, `@testing-library/user-event` |
| `postcss.config.mjs` | The create-next-app type comment that referenced an unlisted package |

52 exports that were only used inside their own file are now private.

These items from the cleanup list were already gone before this round:
- the workbook parity and default JSON files;
- `scripts/extract-workbook-seed.ts`;
- `/api/products` and the saved input sets;
- `kpi-rail.tsx`;
- `tests/parity.test.ts`;
- the create-next-app SVGs.

The local workbook and prompt files are git-ignored and were left in place.

### Decisions

- **Sheet name.** The fifth Excel sheet stays "Mark To Market And Margin", following the capitalisation rule, rather than the "Mark to Market and Margin" written in B17.2.
- **Number Of Spreads.** The stepper keeps its count of 2 in Blank Inputs so the six strike boxes can render. It is a control, not a value, so B1.1 leaves it out.
- **Invalid dates.** The date control cannot hold one, so B3.8 checks a future date in the browser and malformed dates such as 2026-02-30 in the unit tests.
- **Floor level.** A floor at or above protection less the step sits at or above Strike 5, so the strike order rule reports it, naming both strikes.
- **Cross-browser runs.** Rule and number checks run once, on desktop Chromium. The other three projects run the flows, the keyboard, layout and accessibility checks.
- **Production smoke trigger.** Vercel does not post GitHub deployment events for this repository, so the production smoke also runs after CI succeeds on `main`.

## Round 4

### Two input modes

- **Mode switch.** A full-width pill at the top of Inputs: Default Values, with the live spot, today's date and the calculated volatility, and Blank Inputs, where every field starts empty with an "Eg …" placeholder and the selects ask to choose. Switching asks to confirm, then resets the inputs and clears the results. Nothing is persisted.
- **Blank Inputs.** The expiry count comes first and that many empty month rows appear; computed dates show "-" until they can be worked out. Fetch Live Spot and Compute Volatility From History fill only their own fields. Surface parameters still come from the desk database.
- **Validation.** `lib/inputs/validate.ts` returns every missing or invalid field with its section, label, message and fix. Run Simulation with errors opens "Missing Or Invalid Inputs", grouped by section, with Go To First Field; closing it focuses the first invalid field. Invalid fields get `aria-invalid`, a red ring and inline text. Expiries past the surface stay a warning, so the desk product still runs.
- **Run gate.** Results appear only after a successful run. Changing any input brings the gate back with Inputs Changed; Pricer and hedge volatility overrides and market data changes keep the results and show the banner.
- **Test ids.** Every field is `input-<key>`, and every button, table, dialog and tab has a `data-testid`.

### Capitalisation

- Every word of headings, tabs, buttons, table headers, popup titles, field labels, Excel sheet names and header rows, and Logic Atlas titles and cards is capitalised, small words included. `lib/format/title-case.ts` holds the rule and the allowlist (%, ₹, Cr, L, numbers, dates, BSE, NSE). The Excel sheet is now "Mark To Market And Margin".

### Accessibility

- Gold label text on light panels is a deeper shade for 4.5:1 contrast, the dark ghost buttons are lighter, and every scrolling table is a labelled, keyboard-focusable region.

### Test framework

- Vitest split into unit, component, API and export layers with v8 coverage thresholds; Playwright across Chromium, Firefox, WebKit and Pixel 7 in mock mode with page objects; axe, visual, performance and read-only production specs; Lighthouse budgets; CI with 4 shards and a production smoke after each deployment. See [07 · Testing and Debug](07-testing-debug.md).

## Round 3

### Tables and copy

- **Single source.** Every headline, summary block, Pricer table, Product Description table, Day 1 grid and stress grid is defined once in `lib/tables.ts`, then rendered on screen and written to Excel.
- **Summary Sheet.** Market and Rates, Product Specification, Final Expiries, Product Greeks, Costs, Options Details, Day 1 Vega Hedge, and Volatility and Margin, each as a table.
- **Pricer.** Pot Computation lists B5 to V5 in sheet order. The leg grid header is the strike as "137% · 1,05,901" over the real expiry date; "Strike Block", "Field" and "Expiry N" are gone. Rows follow Pricer column A. Only live legs are shown.
- **Product Description.** Term Sheet, Product Details, Maturity Details, Greek Details with the sheet's twelve rows, and Weighted Average Rates. The payoff chart and scenario table follow the Primary SP Dashboard, and the Description column is gone.
- **Day 1 Vega Hedge.** The fair, exchange and stressed grids use the Pricer row set.
- **Mark to Market and Margin.** The group header row, the helper columns and the jargon intro are gone; the headline is a table.
- **Copy.** "%" replaces the word "percent" everywhere, including popups and Excel. No bracketed text.

### Market data

- **Forward data only.** Pricing Params rows from the valuation month on, and implied dividends from the valuation date on. Older rows are never looked up by a live expiry.
- **Surface Parameters editor.** Bid or Offer, Volatility Bump, Incremental Margin, Full Margin, Margin Cost, Forward Sell Rate, the dividend factor, both rate caps, the Premium Growth Rate link and the rate curve. Saved per month in the desk database, with a Reset.
- **Vol surface toolbar.** Edit Surface, Upload Surface and Download Surface, with cell validation. Download Surface writes the upload layout. Expiry rows before the valuation date are hidden.
- **Labels.** They follow the underlying: Reference Underlying Price, the selected underlying's strike row, and Implied Dividend In Index Points.

### Footer, status and Logic Atlas

- **Footer.** Both closes, Fetched At in IST, the market status, the data source, the Mongo status and the desk clock. The header strip keeps the valuation date, surface and simulation status.
- **Market status fix.** A weekday before the open was labelled a holiday or weekend. It is now Pre Open.
- **Logic Atlas.** Twelve sections with detailed descriptions, formulas in words with their sheet and row, edge cases, a primitives table, and a Debug Drawer with live goal-seek steps, per-leg values and the curve points used.

### Verification

- **Tests.** Acceptance tests for the closed form, parity, Greeks, the goal seek, Mark to Market parts and the expiry rule. A frozen regression fixture with explicit dates ties out to the approved numbers.
- **Scripts.** `verify:pricer`, `verify:vol-upload`, `verify:edge-cases`, `verify:mongo`, `bake:vol-surface` and `e2e:local` match the other desk apps.
- **Findings.** The saved sheet's H69 points at the 29-Oct-2026 row, not its August valuation month. The live-spot figures of 12,320.29 and 8.86% came from Round 1's last-Thursday expiries. See [02 Calculation Logic](02-calculation-logic.md#regression-and-live-tie-outs).

## Round 2

### Model

- **Live defaults only.** The saved-day mode and every fixed-date default are gone. Spot comes from the last close, the valuation date is today in India, daily volatility is calculated from one year of history, and the surface and its parameters come from the latest month in the desk database. Product terms are unchanged.
- **Strikes are the primary inputs.** Spreads, target, protection and the decay floor are read from them. The top participation is derived from the coupon, can be overridden and resets to derived. Spread edits write back to strikes.
- **Option Type.** One Put or Call input feeds every Option Type column on screen and in Excel.
- **Expiries.** The weekday is fixed by the underlying, Sensex Thursday and Nifty Tuesday. The date is the nearest such weekday to the valuation date plus the months times 30.5 days. Manual dates are removed. The count runs from 1 to 8 and months must rise strictly.
- **Rate curve.** The curve is a list of tenors anchored at the valuation date and extended a year past the longest expiry, so Upper and Lower Maturity always resolve. This fixes the stale curve that ended before the trade date.
- **Forward growth.** Every leg takes the Forward Sell Rate of the valuation month, as `'Pricing Params'!H69` does.
- **Discount yield cap.** The cap now depends on the option type and Bid or Offer.
- **Bid or Offer** moved from the inputs to the surface parameters, Bid by default.
- **Mark to Market loop.** The spot bump is set, the delta read, and the bump reset to 0 for every move, as the macro does; the reset is checked after every run.
- **Volatility overrides.** Any Pricer leg and the Day 1 fair volatility can be overridden, with Overridden badges and reset.

### Interface

- Full-width pill tabs with icons in the Primary SP Dashboard style, a market strip, a command palette and a new header with the upload shortcut.
- Inputs holds inputs only. Strikes sit in one row of cards with roles, units and Buy or Sell. Volatility and Margin is split into five subsections with a Compute From History button.
- **Run Simulation** replaces live repricing. Output tabs ask for a run until the first one and show an Inputs Changed banner when the inputs move.
- Every card rail is replaced by a Headline table, and every block is a full-width table.
- Blocking popups with a How To Fix line for every edge case. See [10 Edge Cases](10-edge-cases.md).
- Market Data edits Bid or Offer, the rate caps and the rate curve tenors.
- Logic Atlas uses the Primary console layout: module rail, pipeline with node selection, Module Intelligence, Module Outputs, Flows and the Debug Drawer.

### Removed

- Saved input sets, input persistence and the products API.
- The saved-day defaults, their fixtures, the extraction script and the parity test, replaced by invariant tests.

## Round 1 fixes still in place

| Issue in the original sheet | What the app does |
|---|---|
| The Inbuilt is a pasted goal-seek result and goes stale. | Brent's method solves it on every run to 1e-10. |
| The MTM macro leaves the Pricer spot shocked. | The bump is reset to 0 after every move. |
| Copied rows and difference formulas sit inside the vol lookup range. | Only real expiry rows are read; beyond the last row the vol is held flat. |
| The payoff table hard-codes every constant. | The payoff is generated from the inputs. |
| Strike keys, the 70 strike and the floor units are hard-coded. | Strikes and Floor Units are inputs; units come from the slope rule. |
| The macro delta range stops two columns short. | The full leg set is always summed. |
| The Summary vol is weighted by signed vega. | The value is kept and labelled; an Absolute Vega Weighted Volatility sits beside it. |
| Broken names, external links and dead sheets. | Not reproduced. Values that cannot be computed show "-" with a tooltip. |
| Dates shown as 00-Jan-00 or a time. | Every date is DD-MMM-YYYY or "-". |
| Abbreviations, brackets and "/" in labels. | Full words throughout. |
| Hard-coded 100 crore notional. | Notional in Crore is used everywhere. |
| Exact-date Pricing Params lookups. | Lookups take the row on or before the date. |
| Excel caps sheet names at 31 characters. | The fifth sheet is "Mark to Market and Margin"; its masthead has the full title. |

## The margin loop

The margin depends only on the legs, the hedge and the market, not on the Inbuilt. The fixed-point loop is kept and settles on its first pass; the count is in the Debug Drawer.
