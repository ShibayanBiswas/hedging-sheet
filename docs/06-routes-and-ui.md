# 06 · Routes and UI

## Shell

- **Header.** Logo, title, the underlying badge, Search with Ctrl K and Upload Volatility Surface. Every surface is plain white.
- **Tab actions.** The far right of every tab's heading row: Reset To Defaults on Inputs, or Clear All Inputs in Blank Inputs mode, then Download Excel, then Download PDF. One height, glass style, icon and label; on a phone they take their own right aligned row. Download Excel is enabled after a run and turns off while the inputs differ from that run. On Market Data the surface buttons keep their own row under the description.
- **Branded downloads.** Every PDF, each tab's and the Guide, opens every page with the Anand Rathi Wealth wordmark (`public/brand/arwl-logo.png`, 165 pt wide at its own 1280 by 290 proportions), the tab's title and subtitle, and a maroon and gold rule (`lib/pdf/brand.tsx`); the Guide also has a cover page with the wordmark and its contents. Every sheet of the hedging workbook and of the surface file carries the wordmark above its masthead, 212 by 48 px. The browser fetches the PNG once for all of them (`fetchBrandLogoBase64`); if it cannot, a PDF names the firm in text.
- **Wide screens.** Content stops at 1680 px and centres; the header, tabs, Run bar and footer share its side margins. The Run bar's background still reaches both window edges.
- **Inside SP Workstation.** The parent changes tab without reloading the frame by sending `{ type: "hedging-sheet:navigate", path: "/pricer" }` with `postMessage` to the iframe. It is accepted only from `window.parent`, only from `https://sp-workstation.vercel.app` (and `http://localhost:3000` or `http://127.0.0.1:3000` outside production builds), and only for a route in `lib/navigation.ts`. The client router changes tab, so the run stays.
- **Strip.** The valuation date, the active surface month and the simulation status: Not Run, Running, Up To Date or Inputs Changed.
- **Tabs.** One full-width pill bar. The tabs share the width, each with an icon, and the active pill slides between tabs on a spring. From 1024 px every tab is visible on one line. Between 1024 and 1359 px the labels use the caption size, 4 px of padding and a 16 px icon, so a wide fallback for Segoe UI still fits. From 1360 px they use the body size and a 20 px icon. Below 1024 px the bar scrolls sideways with faded edges and keeps the active tab in view.
- **Footer.** Nifty and Sensex closes, Fetched At in IST, the market status (Open, Pre Open, Closed, Holiday or Weekend), the data source, the Mongo status and the desk clock. On phones and short screens it keeps two lines: the closes, then Fetched At and the market status.
- **Rendering.** Every page renders per request, because Inputs opens on today's date in India; a page built ahead of time would carry the build date.

### Sizes on every screen

- **Type and spacing.** One scale in `app/globals.css` and `tailwind.config.ts`. Font sizes grow smoothly from 320 px to 2560 px: Display 28 to 44 px, H1 24 to 34, H2 20 to 26, H3 17 to 21, Body 14 to 16, Table 13 to 15, Table Head 12 to 14 and Caption 12 to 13. Spacing uses 4, 8, 12, 16, 24, 32, 48 and 64 px; sections pad 16 px on phones, 24 on tablets and 32 on desktops. Icons are 14, 16, 20, 24 or 32 px with a 1.75 stroke; tab icons are 16 px on phones, 20 px from 768 px, 16 px from 1024 to 1359 px, and 20 px again from 1360 px.
- **Header.** Sticks to the top from 640 px wide and 500 px tall; on smaller screens it scrolls away so the form keeps its room.
- **Inputs.** Each group spans the full width. Fields sit in one column on phones, two from 640 px, four from 1024 px and six from 1280 px, with the label above the box and the helper text behind an icon before the label. The Run Simulation bar stays pinned to the bottom edge and clears the phone home indicator.
- **Tables.** The Primary SP Dashboard DataTable: 11 px bold upper case headers with 14 by 20 px padding, 14 px cells with 12 by 20 px padding, numbers right aligned with tabular figures, nothing wraps. Only the header row is sticky; no column is pinned. A table wider than the screen scrolls inside its own box, at most min(72 dvh, 780 px) tall, with a white fade on the side with more to see, so the page never scrolls sideways.
- **Controls.** Buttons, nav pills, tabs, the mode switch, selects, steppers, segmented controls and chips are gold glass: a translucent fill, a gold border and a backdrop blur, with hover, pressed, focus and disabled states. Run Simulation is a stronger maroon to gold glass.
- **Popups.** Full-height sheets from the bottom on phones, centred dialogs from 640 px; the content scrolls inside.
- **Charts.** Fewer axis ticks and tighter margins on phones.
- **Touch.** On touch screens every button, tab, select and checkbox is at least 44 by 44 px.

## Tabs

| Route | Tab | Needs a run |
|---|---|---|
| `/` | Inputs | No |
| `/summary` | Summary Sheet | Yes |
| `/pricer` | Pricer | Yes |
| `/product` | Product Description | Yes |
| `/vega-hedge` | Day 1 Vega Hedge | Yes |
| `/margin` | Mark To Market | Yes |
| `/market-data` | Market Data | No |
| `/logic-atlas` | Logic Atlas | No |
| `/logic-atlas/guide` | Guide, reached from the Logic Atlas and from every "i"; the Logic Atlas tab stays lit | No |

## Inputs

Inputs holds inputs only, in eight numbered groups in fill order: 1 Underlying And Market, 2 Product Terms, 3 Observation Expiries, 4 Option Positions, 5 Payoff Terms, 6 Rates, 7 Volatility and 8 Margin And Desk Terms. Option Positions and Payoff Terms open together once every expiry is in, so Positions From Payoff, in both cards, can fill the positions from the rows; the last three open once there is a position and every row is filled. Every group is one full-width card, stacked. Fields stretch to fill each row, the last row too, so nothing is left vacant on the right: 6 across from 1280 px, 4 at 1024, 2 at 768 and 1 on phones, 36 px tall with one-line labels and an "i" before each label. Rates, Product Terms and Volatility each fit one row at 1440 px. The header is one line: step, title, a short rule as a muted chip, then the actions and the card's one status chip at the top right. A group stays locked until every field of the steps before it is filled, collapsed to a slim header reading "Complete Step N First": step 2 opens after the Underlying and Valuation Date, step 3 after the expiries, steps 4 to 7 after the strikes and spreads.

- **The "i" help.** Every field, every column of the two tables and every step's header has an "i" (`components/ui/info-popover.tsx`) that opens the field's plain-language help from `lib/manual/field-help.ts`, the same words the Guide prints: What It Is, Example, Typical Value, App Limits from the very rule the field is checked with, If You Raise Or Lower It and a Tip, with what the field holds on this product where that changes, such as the Start Level's rounding, and a Read More In The Guide link to the field's card. It opens on a click, a tap, Enter or Space, as a non-modal dialog on the page body in fixed position inside the window; Escape, its close button or a press outside closes it with focus back on the "i"; Tab stays inside it; one is open at a time. It is a small ringed control like every other button; a step's "i" sits in its heading's line. On touch screens and below 1024 px it is a 44 px target with the ring at its centre. The Reference Prices on Market Data carry one too.
- **Underlying And Market.** Underlying, Valuation Date, Spot and Hedge Strike share one row with Start Level and Fetched At as read-only tiles.
- **Counts.** Number Of Expiry Dates (1 to 120) is a typed count with a stepper either side, committed on leaving the field or Enter and clamped into range. In Blank Inputs it is empty until typed. Payoff Terms take up to 100 rows and Option Positions up to 100 positions; each Add button stops at the limit.
- **Option Positions And Payoff Terms.** Two full-width tables of single-line rows about 40 px tall. Option Type and Buy Or Sell are each one segmented toggle. Below 700 px a table scrolls sideways inside its own box. Payoff Terms has five columns, Row, Kind, Range, Amount and Pays, and each cell names its own number inside it, by the row's kind: a Spread's From, To and Participation, a Slope's From, To and Slope, a Step's At, Width and Jump. Every number shows its % unit: levels and the Width in % points of the Start Level, the Participation, Slope and Jump as % of the index's move, 100% for one for one, stored as the engine's multiples at the field. A Spread set from the Coupon reads From Coupon in its Participation cell beside the participation worked out. One line under the rows reads what the rows pay at their top against the Coupon, Rows Pay X · Coupon Y ✓, with Fill From Coupon when they differ or a Spread has no participation yet. Residual Futures shows only as a warning when the rows leave futures over.
- **Dates.** Every date reads 31-Oct-2026. A date field takes that form, 2026-10-31 or 31-10-2026 from the keyboard, or a pick from its calendar button, and commits on leaving the field. Text that is no date goes back to the last value with a popup. The calendar button opens the desk's own calendar, not the browser's, so it works inside SP Workstation's frame, where browsers refuse the native picker to a page from another origin. It opens on the field's month, or today's when the field is empty, with today ringed and the field's date filled, previous and next month buttons and month and year choices. Arrows move a day or a week, Page Up and Page Down a month, Home and End to the week's ends; Enter or Space picks and Escape closes. It opens below the field, above it when there is no room, and always inside the window. A pick commits like a typed date, so an expiry still moves to its month's last expiry day.
- **Numbers.** One grouping style everywhere, on screen, in the PDF and in Excel: 102,202 and 74,151.04, applied once a field loses focus. Percent fields read 8.000 with the % inside the field, and numbers line up on the right.
- **Expiries.** A grid of compact cards, 5 across at 1440 px, each with a date and a role chip, the selector first and Hedge Option Expiry last. A typed date moves to the last expiry weekday of its month, Thursday for Sensex and Tuesday for Nifty, with a note such as "Moved To The Last Thursday, 25-Apr-2030". The median expiry is labelled Observation And Hedge Option Expiry. Quarterly From First Expiry fills the rest three months apart, and Monthly From First Expiry one month apart, each on its month's last expiry day. Raising Number Of Expiry Dates fills the new rows on from the last date: a month apart when the last two dates are a month apart, as after Monthly, otherwise three months apart.
- **Bulk Edit.** Expiries and strikes each take a pasted block from a sheet, tab or comma separated, with a live preview that checks every row. More than 120 expiries or 100 positions are refused, and Apply stays off until every row passes.
- **Field checks.** Every rule lives in `lib/validation/inputRules.ts`. A typed value that breaks a rule is never applied as typed: leaving the field, or Enter, corrects it to the nearest valid value, or its Default Values value, with a note under the field such as "Lowered To The Decay, 1.60" until that field is edited again (`lib/validation/corrections.ts`; every rule is listed in [the Manual](MANUAL.md#corrections-what-a-bad-entry-becomes)). Only the field being committed changes and no popup opens. Text that is no number or date still goes back to the last value with a popup. Run Simulation first corrects what is still broken across fields, with a note, then lists any empty field, by group, as a link to it.
- **Volatility.** Daily and Annual share one row and fill themselves from NSE FOVOLT for the underlying and the valuation date: in Default Values on load and on a new underlying or date, in Blank Inputs once both are set. There is no window or compute button. One chip at the top right of the card reads Fetched, or Edited once a value is typed; a typed value is never replaced by a later answer, and Reset To Defaults fetches it again. One muted line under the row gives the rule and the file, such as "NSE FOVOLT · 20-Nov-2026". When NSE's file cannot be read, the FOVOLT rule on the Yahoo closes fills the fields instead, the chip reads Calculated and the line "FOVOLT Rule On Yahoo Closes · 20-Nov-2026"; when both fail, it gives both reasons, with no popup.
- **Status chips.** One per card: Hedge Strike at the top right of Underlying And Market, the Premium Growth Rate at the top right of Rates, Volatility at the top right of its card. Payoff Terms has none: a Spread set from the Coupon says From Coupon in its own cell.
- **Linked inputs.** The Premium Growth Rate follows the valuation month's Forward Sell Rate plus the Premium Rate Spread, as the workbook's Summary C5 = H69 + 1%, with an Auto toggle beside it: typing a rate turns Auto off (chip Edited), and Auto links it again (chip Calculated). Default Values starts linked; Blank Inputs leaves it to be typed. The Start Level Offset applies After Rounding, or Before Rounding as workbook 4's ROUNDUP(spot + 150, −2).
- **Run bar.** A slim sticky bar from edge to edge of the window, resting on the footer, holds Run Simulation and, on the right, the status chip: Not Run, Running, Up To Date or "Inputs Changed · Run Again".

A pill at the top switches between two modes, after a confirm popup that also clears the results:

- **Default Values.** The live spot, today's date in India, the calculated volatility and the desk terms. Reset To Defaults restores them.
- **Blank Inputs.** The same layout. Every field is empty with an "Eg …" placeholder, or "-" in the strike and spread tables, and the selects read "Select …". Choose the number of expiry dates first, then that many date cards appear. Computed dates show "-" until they can be worked out, and derived fields fill as the inputs arrive and stay editable. Fetch Live Spot and Compute Volatility fill only their own fields. Clear All Inputs empties every field again.

Run Simulation corrects any value that still breaks a rule, notes it under its field, then validates. Missing fields open "Missing Or Invalid Inputs", grouped by section, with Go To Field; closing the popup focuses the first one, and each has a red ring and inline text. A value that breaks a rule is corrected as it is committed, so "Please Fix This Input" and "Coupon Not Reachable" no longer open for a typed value, and Run is never off for one.

Every popup takes keyboard focus and Escape closes it. Focus then returns to where it was, or to the field the popup is about. Arrow keys, Home and End move between the mode tabs and between the section tabs, and Enter opens the focused one.

## Output tabs

Before the first run each output tab shows a centred popup, Run The Simulation To See Results, with Run Simulation and Go To Inputs. Changing any input brings that popup back with an Inputs Changed badge, so stale results are never shown. Pricer and hedge volatility overrides and market data changes keep the results and show an Inputs Changed banner instead. Every tab starts with a Headline table; every block is a full-width table with a sticky header, zebra rows, right-aligned numbers, sideways scrolling inside its own box and a reveal animation.

| Tab | Tables |
|---|---|
| Summary Sheet | Headline, Market and Rates, Product Specification, Final Expiries, Product Greeks, Costs, Options Details, Day 1 Vega Hedge, Volatility and Margin |
| Pricer | Headline, Pot Computation, Payout Construction, Leg Grid |
| Product Description | Headline, Term Sheet, Product Details, Maturity Details, Greek Details, Weighted Average Rates, the payoff chart and Payoff Scenarios |
| Day 1 Vega Hedge | Headline, Hedge Fair Volatility, Hedge Inputs, Margin Computation, Fair, Exchange and Stressed Price Computation |
| Mark to Market and Margin | Headline, Stress Grid |

The payoff chart and scenario table follow the Primary SP Dashboard. The chart has a gradient payoff area, the index level on the right axis, markers at the strikes, a protection band, a tooltip and axes in %. A move box reads off the level and the return. Scenario rows are marked Initial, Target, Protection and Floor.

## Market Data

- **Headline.** Label and value pairs across the full width, four a row from 1024 px and two below: Surface, Source, Fetched At, Bid Or Offer, Expiry Rows, Strike Columns, the reference price and this month's Forward Sell Rate.
- **Reference Prices.** Under the headline, the Reference Nifty Price and Reference Sensex Price, each the level the surface was marked at, with a From The Surface chip; where the surface carries none, the Yahoo close on or before the 1st of its month, with a Yahoo Close chip and the line Yahoo Close On The 1st, No Surface Price. Typing one makes it this desk's own: the chip reads Edited, the line under it names the price beneath and its source, the reset button puts that price back, every run prices on it, and the Inputs and Audit exports record it as Edited. It is kept with the desk's inputs and never saved to the shared surface, so it needs no Desk Key.
- **Volatility Surface.**
  - One toolbar above the grid, as in the Unwinding Calculator: Edit Surface, Upload Surface, Download Current Surface, Download Sample and Reload From Desk Database.
  - Every result shows in a status row under the toolbar, with a toast, and never in a blocking popup.
  - The grid has an Expiry column, the Nifty and Sensex strike rows under Reference Strikes, a Volatility % header over the strike columns, one heat scale with a legend, and a sticky header.
  - While editing, each cell is checked as it is typed, and Save Surface stays off until every cell holds a volatility above 0 and at most 200.
  - An upload is checked in the browser, shown as a preview table and grid, and written only on Confirm Upload.
- **Surface Parameters.** A Parameter and Value table beside the Rate Curve Points table, Tenor In Years and Rate %, from 1024 px, with Edit Parameters, Save and Reset, and its own status row. The Premium Growth Rate Link row sets whether the curve points follow the Premium Growth Rate. Under it, the Surface Reference Prices table's Reference Nifty Price and Reference Sensex Price rows set the levels the desk month's surface is marked at, saved with it and on the Unwinding Calculator's surface; blank is none, and the Yahoo close on the 1st then stands in. Another month's view shows them as set on the desk month's surface.
- **Not shown.** The forward pricing parameters by expiry, the rate curve as read and the implied dividends still drive pricing, and they travel in the Download Current Surface file, but they have no table on the page.

## Logic Atlas

Three sections, laid out as in the Primary SP Dashboard: Flows, Insights and Outputs. Each section scrolls sideways in its own box when a 20 rem column does not fit, so nothing is clipped at any width. The heading has Open Guide and Guide PDF after the status chip and before Download Excel and Download PDF. Open Guide reads the Guide in the app at `/logic-atlas/guide` (`components/guide/guide-reader.tsx`, rendered on the server): the contents at the left from 1024 px and folded at the top below it, each part opened by a maroon band, every field as a card, the four kinds of box, numbered steps, story cards and a payoff chart for every worked example, with Download PDF. Guide PDF downloads the same Guide as a PDF built in the browser (`lib/pdf/guide-pdf.tsx`): a cover, contents with page numbers and links, part openers, a bookmark per section, and Page x Of y. The status chip at the top right reads "Waiting For Run Simulation", "Last Run · 30-Oct-2026 · 2:10 pm IST" from the real run time, or "Inputs Changed · Run Again".

- **Flows.** 13 stage cards in a connected flow, 3 a row at 1440 px, 2 at 1024 px and 1 on phones: Inputs, Live Close, Expiries, Option Positions, Volatility, Surface Lookup, Forwards, Option Pricing, Goal Seek Inbuilt, Pots, Day 1 Vega Hedge, Mark To Market And Margin, and Payoff. Each card has a type chip (Input, Calculation, Output or Check), a description built from the live inputs with "-" for anything missing, Uses and Feeds as links that move to that card, the rule in words, and Last Run values with at most 3 decimals.
- **Insights.** What drives the Inbuilt, the strike carrying the most premium, the hedge strike against spot, the volatility against the surface, and the margin peak, all from the last run. Before a run: "Run Simulation To See Insights".
- **Outputs.** One card per result tab with its headline numbers and an Open link.
- **Stale runs.** A run made with other inputs is never shown; the Atlas waits for Run Simulation.
- **Trace.** In development only, `?trace=1` prints each pipeline stage of a run to the browser console.

## Popups

Every edge case in [10 Edge Cases](10-edge-cases.md) opens a blocking popup with a How To Fix line. Run Simulation repeats the first blocking issue if any remain. Expiries past the last surface row raise a warning popup after the run.

## API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/market/levels` | GET | Last completed Nifty and Sensex closes and the market status |
| `/api/market/volatility` | GET | `?underlying=Nifty` or `Sensex`, `&date=YYYY-MM-DD` (today when left out): the daily and annual volatility from the latest NSE FOVOLT file on or before the date, with the file's date; `source` is `yahoo-closes`, with `nseError`, when the FOVOLT rule on the Yahoo closes stood in; 502 with both reasons when both fail |
| `/api/market/index-at-date` | GET | Closes on a date, for surface anchors |
| `/api/dataset` | GET | Active surface and surface parameters, with their sources |
| `/api/surface` | GET, POST | Read the active surface, or save an edited one |
| `/api/params` | GET, POST | Read or save this month's surface parameters and forward grid |
| `/api/uploads/vol-surface` | POST | Parse, check and store an uploaded surface file |
| `/api/health` | GET | Database connection, counts, the latest surface month and the latest close date |
| `/api/admin/revalidate` | POST | Expire the surface and history caches |

GET routes only read. Every POST needs the Desk Key in the `x-desk-key` header; the app asks for it once per page load in a popup and keeps it in memory only. Without the key the answer is 401; after 20 wrong keys from one address in ten minutes every key from it waits, 429, and saves with the right key have a limit of their own, 120, so an office behind one address is never shut out by a guesser; for a body too large 413, and on a deployment without `DESK_WRITE_KEY` 503.
