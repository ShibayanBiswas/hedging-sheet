# Input Parameters Guide

Every field on the Inputs tab: what it means, its default, the rule it must pass, how Blank Inputs and Default Values differ, and where the engine reads it. Defaults live in `lib/engine/defaults.ts` (`DEFAULT_TERMS`, `defaultInputs`) and `lib/inputs/draft.ts` (`defaultDraft`, `DEFAULT_RULES`); the rules in `lib/validation/inputRules.ts`; the values that follow other inputs in `lib/inputs/derive.ts` (`deriveInputs`). Workbook cells refer to the reference workbooks (`fixtures/reference/reference-workbook.xlsm`, the August 2026 Sensex approval, and `fixtures/reference/nifty-rollover-workbook.xlsm`, the 17-Jul-2026 Nifty rollover). The UI never shows sheet names.

Inputs are never stored. Results appear only after Run Simulation. Every number shows at most 3 decimals, a missing value shows "-", and dates show as 05-Nov-2026.

## Modes

| Mode | Start state |
|---|---|
| Default Values | Sensex, today's India date or the last close, the live Yahoo close, the daily volatility from NSE FOVOLT and every desk term below. |
| Blank Inputs | Every field empty: numbers blank, dates and choices unset, no payoff rows and no positions. Steps unlock in order: Product Terms once Underlying and Valuation Date are in, Payoff Terms once Product Terms is, Option Positions once every payoff row is, Observation Expiries once there is a position and each is filled, the rest together once every expiry is in (`unlockedSteps`). |

Switching mode asks first, then clears the inputs and the last run, and every correction note. A value that breaks a rule is corrected, not refused: see [Corrections](#corrections-what-a-bad-entry-becomes).

## 1 · Underlying And Market

| Field | Meaning | Default | Rule | Blank Inputs | Used in |
|---|---|---|---|---|---|
| Underlying | Nifty or Sensex | Sensex | Required | Empty until picked. Picking one moves every expiry to that index's last expiry weekday (Nifty last Tuesday, Sensex last Thursday) | Index labels, expiry weekday, hedge strike rule, the surface anchor (`referencePriceForUnderlying`) |
| Valuation Date | The trade date | Today in India, or the last close date | Required, a real date, not in the future | Empty; typed as 05-Nov-2026, 2026-11-05 or 05-11-2026, always shown as 05-Nov-2026 | Summary C2; every day count, the forward grid month (`forwardMarket`), default expiries |
| Spot | The index close | The live Yahoo close of the chosen index | Above 0, at most 1,000,000 | Empty; type it or press Fetch. Shown grouped, such as 23,960.60 | Summary C3 and D3 (one spot: the derived spot equals it), Pricer B2 and B27, Day1 Vega Hedge C2 |
| Fetch | Fills the spot with the latest Yahoo close of the chosen underlying | Default Values refreshes with the circular button instead | Needs the underlying first | Fills Spot, then Hedge Strike, Start Level and Fetched At | `/api/market/levels` |
| Hedge Strike | Strike of the Day 1 vega hedge | Auto: Nifty `ceil((spot + 150) / 100) × 100`; Sensex `ceil(spot × 1.006 / 100) × 100`. Nifty 23,960.60 gives 24,200 | Above 0, a multiple of 100 | Fills itself once Underlying and Spot are in; typing one turns Auto off (tag Edited), the Auto toggle turns it back on (tag Calculated) | `autoHedgeStrike`; Summary H23, Day1 Vega Hedge C3 |
| Start Level | The 100% level of every strike | Calculated | Read only | Shows as soon as there is a spot: the spot arriving fills the Start Level Uplift with 0.6% when it is empty | `startLevel`: Pricer B5 = ROUNDUP(spot × (1 + uplift), −2) by default, or rounded down and an offset added, as Product Terms set it. The same rule serves Nifty, so Nifty 24,264.86 gives 24,500 as the Nifty workbook does |
| Fetched At | When the spot on the page was fetched, India time, such as 12:16 am IST | Calculated | Read only | Shows after Fetch, and goes back to "-" once the spot is typed instead | `spotFetchedAt` in the desk provider |

## 2 · Product Terms

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| Product Name | The Product Description title | Accelerator | Free text, at most 120 characters | Product Description title; with no payoff rows, Custom Option Book when blank |
| Notional In Crore | Product size | 100 | Above 0 | Summary C15, Pricer E5, MTM ladder |
| Tenor In Days | Product life | 1,940 | 1 to 7,300, whole days: any period up to 20 years | Summary O10, IRR |
| Coupon | Optional. The return the upside spreads reach; a Spread with no participation takes what is left of it | 102.5% | Blank, or −100% to 1000%; checked against what the payoff pays | Summary D10, Summary L10 |
| Start Level Uplift | Uplift on the spot for the Start Level | 0.6% | 0% to 10% | Pricer B5. Blank Inputs fill it with 0.6% when the spot arrives and it is empty |
| Start Level Rounding In Points | The step the Start Level rounds to | 100 | 1 to 10,000, whole points | Pricer B5 |
| Start Level Rounds | Up, ROUNDUP; or Down, QUOTIENT | Up | Up or Down | Pricer B5; the workbooks round down |
| Start Level Offset In Points | Points added after rounding | 0 | −100,000 to 100,000 | QUOTIENT(spot, 100) × 100 + 100 is Down with an offset of 100 |
| Round To Whole Points | Rupee strikes rounded to whole points | On | On or off | Pricer row 19; workbook 5 does not round |

## 3 · Payoff Terms

Any number of rows, independent of the positions. Each adds a slope over a range of levels, as % of the start level, and the rows add up. See [Payoff Terms](payoff-terms.md).

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| Spread: Lower %, Upper %, Participation | Pays Participation × (Upper − Lower) ÷ 100 between the two levels, over the rupee width | G0: 125 → 127 at 1, and 127 → 137 from the Coupon | Levels above 0% to 500%, Upper above Lower; participation −100 to 100, or From Coupon for one Spread | `compilePayoff`, Pricer C13 and C14, Summary K10 and L10 |
| Slope: Lower %, Upper %, Slope | Adds the slope exactly; a blank Upper runs without limit | G0: 0 → 85 at 1.6 and 0 → 70 at −1 | Lower 0% to 500%, Upper above it or blank; slope −100 to 100 | The decay and the floor's slope back |
| Step: Level %, Band In Points, Size | A drop of Size over the band below the level | G0: 85, 1, 24% | Level above 0%, the band ending above 0%, at least one rupee point wide | The protection drop, protection × decay |
| Payoff Anchor | The return at the start level, or on the top plateau | Return At Start Level, 0% | −100% to 1000% | The payoff's height |
| Kinks, Cash Part, Maximum And Minimum Return, Protection, Level Of A 100% Loss, Residual Futures | What the rows give | Calculated | Read only | `payoffDigest`; the cash part A − 1 is the goal seek's target |

## 4 · Option Positions

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| Positions | 1 to 20, in any order | Six Puts at 137, 127, 125, 85, 84 and 70 | At least one, at most 20 | Pricer leg grid, Summary leg table |
| Strike % and Level In Points | The strike as a % of the Start Level, and in points | – | Above 0%, at most 500%; typing points sets the % to 4 decimals | `rupeeStrike` |
| Put, Call Or Futures | The instrument | Put | Required | A Call where the payoff wants a Put carries its parity futures leg |
| Buy Or Sell | Shown as the payoff's side until picked | Follows the payoff | A side against the payoff's sign is corrected | Pricer row 48 |
| Quantity and Override | The units, from the payoff: the change in its slope across the strike. Override types it, Buy Or Sell giving its sign | Automatic | A typed quantity above 0, at most 1,000 | `positionUnits`, Pricer row 47 |
| Bid Or Offer | Per position | The surface parameter | Surface, Bid or Offer | Discount cap, dividend factor, vol bump, incremental margin |
| Positions From Payoff | One Put at each kink, and a Futures position when the payoff keeps rising | – | Needs every row filled | `positionsFromPayoff` |
| Bulk Edit | Paste positions: Level %, Put, Call or Futures, then optionally Buy Or Sell and Quantity | – | 1 to 100 rows | `parsePositionPaste` |

## 5 · Observation Expiries

| Field | Meaning | Default | Rule | Blank Inputs | Used in |
|---|---|---|---|---|---|
| Number Of Expiry Dates | Observation dates of the product | 6 | 1 to 120, typed or stepped | Empty until typed | `expiryCount` |
| Expiry 1 to n | Final expiries | The last expiry weekday of the months 41, 44, 47, 50, 53 and 56 after the valuation date, the Summary H3 to M3 helpers | After the valuation date, strictly rising; each snaps to its month's last expiry weekday | Empty; Quarterly From First Expiry or Monthly From First Expiry fills the rest from the first, three months or one month apart | `defaultExpiryDates`, `snapExpiry`, `validateSchedule`; Summary C12 to I12 |
| Hedge Option Expiry | Expiry of the Day 1 vega hedge | The median expiry | One of the expiries | Median until picked | `medianExpiryIndex`; Summary D15, Day1 Vega Hedge C4 |

## 6 · Rates

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| NBFC Rate | Funding rate | 8% | 0% to 100% | Summary C4, Pricer NBFC amount |
| Premium Growth Rate | Rate the premium grows at; linked curve points follow it | 6.5% (workbooks: the Pricing Params forward sell rate plus 1%, 7.6% in the Nifty case) | 0% to 100% | Summary C5, the rate curve's linked points, the selling forward cap |
| Margin Growth Rate | Growth of the margin cash | 6.579% | 0% to 100% | Summary C6, Summary Q10 |

## 7 · Volatility

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| Daily Volatility | Daily volatility of the index | Fetched from the NIFTY or SENSEX row of the latest NSE FOVOLT file on or before the valuation date, in both modes, and marked Fetched; when the file cannot be read, FOVOLT's rule on the Yahoo closes, marked Calculated; 0.9% stays in Default Values when both fail | Above 0%, at most 10% | Summary I25; annual = daily × √365 (`annualVolFromDaily`), Summary I26, Day1 Vega Hedge F2 and F3 |
| Leg and hedge volatility overrides | Typed on the Pricer and Day 1 Vega Hedge tabs | The surface volatility plus the bump | Above 0 | `interpolateVolPercent`, Pricer row 32 |

## 8 · Margin And Desk Terms

| Field | Meaning | Default | Rule | Used in |
|---|---|---|---|---|
| Transaction Cost | Product cost | 2.25% | 0% to 20% | Summary C18, Pricer B8 |
| Issuance Cost | Product cost | 0.13% | 0% to 20% | Summary D18, Pricer B9 |
| Margin Cost | Product cost; not used As A Cost | 0% | 0% to 20% | Summary E18, Pricer B10 |
| Exposure Margin | On the hedge's notional | 5% | 0% to 100% | Day1 Vega Hedge M6 |
| Futures Margin | On the residual futures, and As A Cost's futures margin | 20% | 0% to 100% | MTM & Margin req H2 |
| Exchange Forward And Discount Rates | The exchange price of the hedge | 3.48% each | 0% to 100% | Day1 Vega Hedge I2 and I3 |
| Stressed Forward And Discount Rates | The stressed price of the hedge | 3.48% each | 0% to 100% | Day1 Vega Hedge L2 and L3 |
| Shock Sigmas, Shock Days, Volatility Multiplier | The stress move | 6, 2 and 1.25 | Sigmas 0 to 20, days 1 to 30, multiplier 0 to 10 | Day1 Vega Hedge stressed price |
| Margin Rule | How the margin pot is sized | MTM 0% Row | MTM 0% Row; Delta × Spot × Rate; Fixed % Of Notional; As A Cost | Pricer V5; As A Cost moves it into the product cost |
| Margin Rate | The rate on the delta notional, or the share of the notional | 30% | 0% to 100%, under those two rules only | Pricer V5 |
| Funding Rate, Outstanding Ratio | As A Cost: the margin's funding rate and outstanding margin ÷ outstanding structured products | 3%, 0.25 | 0% to 100%; 0 to 10 | Pricer Margin Cost row |
| Forward Growth Rule | The Pricer forward growth | Valuation Month Fwd Sell Rate | Or Per Expiry, as Day 1 O26; or Per Expiry Fwd Sell Rate | Pricer row 28 |
| Rate Cap While Selling Forward | 'Pricing Params'!O2 | Last Curve Point | Or Buying Cap + 0.5% | Pricer row 29 |

## Corrections: What A Bad Entry Becomes

A value that breaks a rule is corrected when it is committed, on leaving the field or Enter, to the nearest valid value, or to its Default Values value where nothing is nearer. A note under the field says what it became, such as "Lowered To The Decay, 1.60", and stays until that field is edited again. Only the field being committed changes: a rule across fields corrects the one just typed, never another the desk typed. No popup opens and Run Simulation is never refused for a value it can correct. It works the same in Default Values and Blank Inputs. The rules live in `lib/validation/corrections.ts`.

Run Simulation first corrects whatever is still broken across fields, such as a Buy Or Sell the payoff no longer gives once the rows are in, on the field each rule names (`correctForRun`), notes it, then runs. Blank Inputs stay blank: an empty field is never filled.

Not corrected, and still refused:

| Case | What happens |
|---|---|
| An empty required field in Blank Inputs | Run Simulation lists it in the Missing Or Invalid Inputs popup |
| Text that is no number, such as "abc", "1e999" or "NaN" | The field goes back to its last value with a "… Reverted" popup |
| Text that is no date, such as 30-Feb-2026 | The date goes back to its last value with a "… Reverted" popup |
| Underlying, the Number Of Expiry Dates, a position's Put, Call Or Futures | Picked from a list, so nothing can break; Run lists any left unpicked |
| A kink with no position, two automatic positions of one type at one strike, an unbounded payoff with no Call or Futures, two Spreads taking the Coupon | Run lists it with its fix: add the position, merge the two, or press Positions From Payoff |

### Every Number Against Its Own Range

The ranges are the rules in each section above (`numberFieldRules`). In order:

| Rule | Corrected to | Note |
|---|---|---|
| Below zero, on a field that only makes sense positive: Spot, Hedge Strike, Tenor In Days, Notional In Crore, Daily and Annual Volatility, Shock Sigmas, Shock Days, Volatility Multiplier, a row's level or band, a position's Strike % and Quantity | Its absolute value, a sign typo | Made Positive, 76,835.78 |
| A decimal in a whole number field: Tenor In Days, Shock Days | Rounded to the nearest whole number | Rounded To A Whole Number, 1,940 |
| A Hedge Strike off its 100 steps | The nearest multiple of 100 | Rounded To The Nearest 100, 77,400 |
| Above the field's maximum | The maximum | Lowered To The Maximum, 100.000% |
| Below the minimum on a field where it is allowed: the rates, costs, margins, Start Level Uplift, a participation, slope or size | The minimum | Raised To The Minimum, 0.000% |
| Zero, or below the minimum after the steps above, on a positive-only field | The Default Values value: Tenor 1,940, Notional 100.00, Daily Volatility 0.900%, Shock Sigmas 6, Shock Days 2, Volatility Multiplier 1.25, a row's level 100.000% and band 1, a position's Strike 100.000% and Quantity 1.00 | Set To The Default, 100.000% |
| A Spot of zero | The last close of the underlying, when it has arrived | Set To The Last Close, 76,835.78 |
| A Hedge Strike of zero | The auto hedge strike from the Spot | Set To The Auto Hedge Strike, 77,300 |
| A zero with nothing to fall back on, such as a Spot before any close | The field keeps what it had | Kept, It Must Be Above Zero, 76,835.78 |

### Rules Across Fields

| Field committed | Rule | Corrected to | Note |
|---|---|---|---|
| Valuation Date | Not after today | Today | Moved To Today, 28-Oct-2026 |
| Valuation Date | Before Expiry 1 | The day before Expiry 1 | Moved Before Expiry 1, 27-Mar-2030 |
| Expiry n | On its month's last expiry weekday, Thursday for Sensex and Tuesday for Nifty | That day | Moved To The Last Thursday, 25-Apr-2030 |
| Expiry n | After the Valuation Date and after Expiry n − 1 | The first expiry after it | Moved After Expiry 1, 25-Apr-2030; Moved After The Valuation Date, 29-Oct-2026 |
| Expiry n | Before Expiry n + 1 | The last expiry before it | Moved Before Expiry 3, 29-Aug-2030 |
| Expiry n | On or before the maturity, Valuation Date plus Tenor In Days | The last expiry on or before it | Moved Before The Maturity, 29-Jan-2032 |
| Expiry n | No expiry month left between its neighbours | It keeps what it had | Kept, No Expiry Month Between Expiry 1 And Expiry 3 |
| Tenor In Days | Long enough to reach the last expiry | The days from the Valuation Date to it | Raised To Reach Expiry 6, 1,737 |
| A Spread's or Slope's Upper | Above its Lower | One point above the Lower | Raised Above Lower, 128.000% |
| A Spread's or Slope's Lower | Below its Upper | One point below the Upper | Lowered Below Upper, 126.000% |
| A Step's Band | The band ends above 0% | One point below the Level | Lowered Below The Level, 84.00 |
| A Spread's Upper or a Step's Band | At least one rupee point wide at the Start Level | One point wide | Widened To One Point, 100.0094% |
| Coupon, with a Spread taking its participation from it | Above what the other rows pay at that Spread's top, so it keeps a share | The smallest Coupon above it, in 0.001% steps | Raised Above What The Other Rows Pay, 2.001% |
| Coupon, with every participation typed | What the payoff pays at the top of its upside spreads, or on its top plateau | That | Set To What The Payoff Pays, 82.000% |
| A position's Buy Or Sell, its quantity from the payoff | The side the payoff needs | That side | Set To Sell, The Payoff Needs It |


**At Run Simulation.** Whatever is still broken is corrected on the field the rule names: a row's level against its pair on that level, a Coupon the payoff does not pay on the Coupon, a Buy Or Sell on its position, an expiry past the maturity on the expiry. With no payoff rows the positions are the payoff, so only each position's own range applies.

## Where Each Value Flows

`components/inputs/input-sections.tsx` edits `DeskInputs` through `setInputs`, which runs `deriveInputs`. Run Simulation validates with `validateDeskInputs`, refreshes the market (`/api/dataset`) and prices in a Web Worker with `computeHedgingSheet` on `forwardMarket(market, valuationDate)`. The goal seek on the Inbuilt is `brentSolve`. The tests are `tests/unit/blank-autofill.test.ts`, `tests/unit/positions.test.ts`, `tests/payoff-rows.test.ts`, `tests/golden/g0-workbook.test.ts`, `tests/golden/g1-nifty-rollover.test.ts` and the six workbook goldens `tests/golden/wb1` to `wb6`.
