# Hedging Sheet Manual

How To Input And Replicate Any Option Position Structure As A Structured Product. The same text is the Guide PDF on the Logic Atlas; both come from `lib/manual/content.ts`, so edit it there and run `npm run docs:manual`.

## How To Use This Manual

The Inputs page has eight steps, in this order. Each step opens once the one before it is filled. Blank Inputs starts every field empty; Default Values fills the desk's default Accelerator with the live close and today's date.

- 1 Underlying And Market
- 2 Product Terms
- 3 Observation Expiries
- 4 Option Positions
- 5 Payoff Terms
- 6 Rates
- 7 Volatility
- 8 Margin And Desk Terms

Option Positions open once every expiry is in, and Payoff Terms with them: no position yet is fine, because Positions From Payoff fills them from the rows. Rates, Volatility and Margin And Desk Terms open once there is a position and every payoff row is filled. Every change recomputes the kinks, the quantities and the cash part at once; only Run Simulation prices.

Levels are % of the Start Level. A % field is typed in % points and shown with its % sign. A value that breaks a rule is corrected to the nearest valid one when you leave the field, with a note under it; text that is no number goes back to the last value with a popup.

## 1 Underlying And Market

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Underlying | Nifty or Sensex | Pick one | Sensex | The expiry weekday (Nifty the last Tuesday, Sensex the last Thursday), the hedge strike rule and the surface's Reference Price |
| Valuation Date | The trade date | A date, not after today | Today in India, or the last close | Every day count, the forward month and the default expiries |
| Spot | The index close | Above 0, at most 1,000,000 | The live Yahoo close | The Start Level, every rupee strike and every option price |
| Hedge Strike | The Day 1 vega hedge strike | A multiple of 100 | Auto: Nifty spot + 150, Sensex spot × 1.006, rounded up to 100 | The Day 1 Vega Hedge tab |
| Start Level | The 100% level of every strike | Read only | Spot × (1 + uplift), rounded as Product Terms say | Every strike in points |
| Fetched At | When the spot was fetched | Read only | - | Nothing; it shows the spot's age |

## 2 Product Terms

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Product Name | A free label for the product | Any text, at most 120 characters | Structured Product | The Product Description title and the exports; nothing else |
| Notional In Crore | The product size | Above 0, at most 100,000 | 100 | Every rupee amount and contract count |
| Tenor In Days | The product's life | 1 to 7,300 whole days, up to 20 years | 1,940 | The maturity, the pots' growth and the IRR |
| Coupon | Optional: the return the upside Spreads reach | Blank, or −100% to 1,000% | 102.5% | A Spread with its participation From Coupon takes what is left of it; a typed Coupon is checked against the payoff |
| Start Level Uplift | Uplift on the spot | 0% to 10% | 0.6% | The Start Level |
| Start Level Rounding In Points | The step the Start Level rounds to | 1 to 10,000 | 100 | The Start Level |
| Start Level Rounds | Up or Down | Up or Down | Up | The Start Level; the older workbooks round down |
| Start Level Offset In Points | Points added after rounding | −100,000 to 100,000 | 0 | The Start Level |
| Rupee Strikes | Whole points, or unrounded | Whole Points or Unrounded | Whole Points | Every strike in points, and so the units of a Spread or Step |

## 3 Observation Expiries

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Number Of Expiry Dates | How many observation dates | 1 to 120 | 6 | Every position is held in equal parts at every expiry |
| Expiry 1 To n | The observation dates | After the Valuation Date, rising, on or before the maturity | The last expiry weekday of months 41, 44, 47, 50, 53 and 56 | Each date moves to its month's last expiry weekday; the legs price to it |
| Hedge Option Expiry | The Day 1 hedge's expiry | One of the expiries | The median | The Day 1 Vega Hedge tab |
| Monthly, Quarterly, Bulk Edit | Fill the dates from the first, or paste them | - | - | The dates |

Averaging: each position is split equally over the expiries, 1 ÷ n at each, in two halves. The book then pays the average of the payoff at each date, which is exactly an average of returns, and the desk's strip hedge of a payoff on the average level. Any count from 1 to 120 and any spacing works.

## 4 Option Positions

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Positions | The option book: any Puts, Calls or Futures, bought or sold | 1 to 100, in any order | Six Puts at 137, 127, 125, 85, 84 and 70 | Every leg on the Pricer, Summary, Vega Hedge and Margin tabs |
| Strike % and Level In Points | The strike as % of the Start Level, or in points | Above 0%, at most 500% | - | The leg's strike; typing points sets the % to 4 decimals |
| Put, Call Or Futures | The instrument | Pick one | Put | A Call where the payoff wants a Put carries its parity futures, so it pays as the Put |
| Buy Or Sell | The side | Buy or Sell | Follows the payoff | A side against the payoff is corrected to the one it needs |
| Quantity and Override | Units per Start Level of notional | Automatic, or typed above 0 to 1,000 | Automatic | Automatic is the change in the payoff's slope at the strike; a typed one is kept, and a gap from the payoff is warned |
| Bid Or Offer | Which side of the market the leg prices on | Surface, Bid or Offer | Surface | The rate cap, the dividend factor and the volatility add-on |
| Positions From Payoff | One automatic Put at each kink, and a Futures when the payoff keeps rising | Needs every row filled | - | Replaces the positions; it is also under the Payoff Terms rows |
| Bulk Edit | Paste Level %, Put, Call or Futures, then Buy Or Sell and Quantity | 1 to 100 lines | - | Replaces the positions |

## 5 Payoff Terms

Any number of rows, up to 100, in any order and independent of the positions. Each row adds a slope over a range of levels and the rows add up, so they may overlap.

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Spread | Pays Participation × (Upper − Lower) ÷ 100 between Lower and Upper | Levels above 0% to 500%; participation −100 to 100, negative for a give-back, or From Coupon for one Spread | Default Values: 100% to 110% at 1 | A kink at each end |
| Slope | Adds the slope from Lower to Upper exactly | Lower from 0%, Upper above it or blank for No Limit; slope −100 to 100 | 0% to 85% at 1 | A kink at each end; a blank Upper is an uncapped rise or fall |
| Step | A jump of Size at Level, spread over Band points below it | Level above 0%; Band above 0 and ending above 0%; Size −10,000% to 10,000%, either sign | 85%, 1, 24% | Two kinks, at Level and Level − Band: a digital |
| Payoff Anchor | What fixes the height: the return at the Start Level, or on the plateau above every row | −100% to 1,000% | Return At Start Level 0% | Moves the whole payoff up or down |
| Cash Part | What the pots pay on top of the book: the goal seek's target | Read only | - | The Inbuilt |
| Return Range | The highest and lowest return from 0% to 500% | Read only | - | No Limit when the payoff keeps rising |
| Protection | How far below 100% the return at the Start Level holds | Read only | - | The Summary and Product Description |
| Level Of A 100% Loss | Where the client has lost everything | Read only | Never | A warning when it comes before a 90% fall |
| Residual Futures | The top slope the positions leave | Read only, must be 0 | - | Add a Call or Futures when it is not |
| Kinks | Each level where the slope changes, and the units it needs | Read only | - | The quantity of the position there |

## 6 Rates

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| NBFC Rate | The NBFC's funding rate | 0% to 100% | 8% | The NBFC pot |
| Premium Growth Rate | The rate the premium grows at; linked curve points follow it | 0% to 100% | Linked: this month's Forward Sell Rate plus the Premium Rate Spread, as the workbook's Summary C5, such as 6.6% + 1% = 7.6% for November 2026. Typed over, it stays; Auto links it again | The premium pot and the rate curve |
| Margin Growth Rate | Growth of the margin cash | 0% to 100% | 6.579% | The margin pot |

## 7 Volatility

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Daily Volatility | The index's daily volatility | Above 0%, at most 10% | NSE FOVOLT for the date; FOVOLT's rule on the Yahoo closes when the file cannot be read | The Day 1 vega hedge and the stress moves; typing it marks it Edited |
| Annual Volatility | Daily × The Square Root Of 365 | Typed or calculated | - | Sets the daily volatility |

Each leg's own volatility comes from the surface on Market Data, plus the bump; the Pricer tab can override a leg's.

## 8 Margin And Desk Terms

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Transaction Cost, Issuance Cost, Margin Cost | Product costs | 0% to 20% | 2.25%, 0.13%, 0% | The product cost and the Inbuilt |
| Exposure Margin, Futures Margin | Margins on the hedge and the futures | 0% to 100% | 5%, 20% | The Margin tab |
| Exchange And Stressed Forward And Discount Rates | The hedge's exchange and stressed prices | 0% to 100% | 3.48% each | The Day 1 Vega Hedge tab |
| Shock Sigmas, Shock Days, Volatility Multiplier | The stress move | 0 to 20, 1 to 30, 0 to 10 | 6, 2, 1.25 | The stressed hedge price |
| Margin Rule | How the margin pot is sized | MTM 0% Row, Delta × Spot × Rate, Fixed % Of Notional, As A Cost | MTM 0% Row | The margin pot; As A Cost moves it into the product cost |
| Margin Rate, Funding Rate, Outstanding Ratio | The rates the chosen rule reads | 0% to 100%; 0 to 10 | 30%, 3%, 0.25 | Shown only under their rule |
| Forward Growth Rule | The Pricer's forward growth | Valuation Month Fwd Sell Rate, Per Expiry As Day 1 O26, Per Expiry Fwd Sell Rate | Valuation Month | Every leg's forward |
| Rate Cap While Selling Forward | Pricing Params O2 | Last Curve Point or Buying Cap + 0.5% | Last Curve Point | The discount rate a leg takes |

## Market Data

The volatility surface is shared with the Unwinding and Swap desks. Upload Surface and Edit Surface save it for every desk and need the Desk Key. Surface Parameters (bump, margins, forward sell rate, rate caps, rate curve) are this desk's and also need the Desk Key to save; their Reference Nifty and Sensex Prices belong to the surface, so a change to them is saved for every desk, as an edited grid is.

The Reference Nifty and Sensex Prices are the levels the desk marked the surface at, stored with it from its file or from Surface Parameters. They stand for the surface's own month and for any month it is carried into, since its volatilities were marked at its own level. Only for an index the surface carries no price for, the Yahoo close on or before the 1st of the surface's month stands in, shown and priced but never stored. Market Data says which each is: From The Surface, or Yahoo Close On The 1st, No Surface Price. An upload whose file carries no Reference Price keeps the one stored with that month's surface.

| Field | Meaning | Units And Range | Default | How It Moves The Outputs |
|---|---|---|---|---|
| Reference Nifty Price, Reference Sensex Price | The 100% anchor of the surface's strike columns | Above 0 | The surface's own price; the Yahoo close on or before the 1st of its month only when it has none | Every leg's volatility and the Reference Strikes, never the dividends: both indices price the dividend list as entered. A price typed on Market Data is this desk's own: it shows Edited, resets with one click to the surface's price or the Yahoo close beneath it, prices every run, is recorded as Edited in the Inputs and Audit exports, and is never saved to the shared surface |
| Volatility Surface | Volatility by expiry and strike, in % | Above 0, at most 200 | The shared surface | Every leg's volatility: across the strikes, then linear in days between expiries |
| Surface Parameters | Reference Nifty and Sensex Prices, Bid Or Offer, bump, margins, forward sell rate, caps, rate curve, dividends | As shown; a Reference Price above 0 or blank | This month's saved values | Every leg's rates and margins; the Reference Prices, every leg's volatility |

## From Payoff Rows To Option Positions

1. Each row adds a slope over its range. A Slope adds its slope. A Spread adds its participation; in the book it is spread over the rupee strikes of its ends, so its pay is exact. A Step adds Size over its band of Band points below Level: a digital.
2. The slopes add up on every range between row ends. The Payoff Anchor fixes the height: the return at 100%, or on the plateau above every row.
3. A kink is a level where the total slope changes. The units there are the slope above less the slope below: Buy when positive, Sell when negative.
4. A Put and a Call both change the slope by +1 per unit across their strike, so either can sit at a kink. A Call where the payoff wants a Put carries its parity futures and pays as the Put; a Put and a Call at one strike split the units so no futures are left.
5. The slope above the highest kink needs a Call or a Futures position, or the payoff is unbounded with nothing to hold it. Positions From Payoff adds a Futures at 100% when it is not 0.
6. The Cash Part, A − 1, is what the payoff pays at 100% less what the book pays there. The goal seek solves the Inbuilt so the pots pay it.

| Range | Rows Active | Slope |
|---|---|---|
| 0% To 70% | Slope 1.6 and Slope −1 | 0.6 |
| 70% To 84% | Slope 1.6 | 1.6 |
| 84% To 85% | Slope 1.6 and the Step: 24% over a 1 point band is 24 | 25.6 |
| 85% To 125% | None | 0 |
| 125% To 127% | Spread at 1 | 1 |
| 127% To 137% | Spread From Coupon: (102.5% − 2%) ÷ 10% = 10.05 | 10.05 |
| Above 137% | None | 0 |

Worked through for the default Accelerator, the slope above less the slope below at each end: 70% Buys 1.6 − 0.6 = 1; 84% Buys 25.6 − 1.6 = 24; 85% Sells 25.6; 125% Buys 1; 127% Buys 10.05 − 1 = 9.05; 137% Sells 10.05. Above 137% the slope is 0, so no futures are left.

### The Default Accelerator, Row By Row

2% from 125% to 127%, the rest of the 102.5% Coupon to 137%; 15% protection, 1.6 below 85%, 0.6 below 70%. Cash Part 102.50%, Return Range 102.50% To −90.00%, Level Of A 100% Loss Never, Residual Futures 0.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 125% To 127%, Participation 1 |
| Row 2 | Spread 127% To 137%, Participation From Coupon |
| Row 3 | Step At 85%, Band 1, Size 24% |
| Row 4 | Slope 0% To 85%, Slope 1.6 |
| Row 5 | Slope 0% To 70%, Slope -1 |

Anchor: Return At Start Level 0%. Coupon: 102.5%.

Kinks: 137% Sell 10.05 · 127% Buy 9.05 · 125% Buy 1 · 85% Sell 25.6 · 84% Buy 24 · 70% Buy 1.

Positions: Put At 137%: Sell 10.05 · Put At 127%: Buy 9.05 · Put At 125%: Buy 1 · Put At 85%: Sell 25.6 · Put At 84%: Buy 24 · Put At 70%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -90% | -60% | -48% | -32% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 32.15% | 102.5% | 102.5% | 102.5% | 102.5% |

## Entering Option Positions Directly

With no payoff rows, the positions are the product: add each one, pick Put, Call or Futures and Buy or Sell, turn Override on and type its quantity in units per Start Level of notional. A Call is a real call. The pots return the notional, and the payoff is the book's own.

With payoff rows, leave the quantities automatic: they follow the payoff. A typed quantity is kept as typed, and the Payoff Terms warn how far it moves the book off the payoff.

### Seagull, Typed As Positions

No payoff rows: long futures, buy a 95% Put, sell an 85% Put and a 110% Call, each quantity typed.

No payoff rows: the positions are the product.

Positions: Futures At 100%: Buy 1 · Put At 95%: Buy 1 · Put At 85%: Sell 1 · Call At 110%: Sell 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |

## How To Replicate Any Option Structure

1. Draw the payoff at maturity against the final level, as % of the start level.
2. Break it into straight pieces. A piece between two levels is a Slope; a piece that pays a fixed amount over a range is a Spread; a jump is a Step with a small Band.
3. Set the Payoff Anchor to the return at 100%, or to the return on the top plateau when that is what the term sheet states.
4. Leave one Spread From Coupon if the term sheet states the Coupon and not that Spread's participation.
5. Check the Kinks, Return Range, Protection and Level Of A 100% Loss against the term sheet.
6. Press Positions From Payoff, or type the positions you want: any Puts, Calls or Futures at the kinks. Residual Futures must read 0.
7. Run Simulation.

Static options on one index replicate any payoff of its level at maturity: every European, at maturity structure on a single underlying. Spread over several observation expiries, the book pays the average of the payoffs at those dates: exact for a product that pays an average of returns, and only a strip hedge for a payoff on the average level.

## Common Mistakes

- Typing a Step's Size as the level it falls to: Size is the jump, such as 24% for a drop from 0% to −24%.
- Typing the band in rupee points: Band is in % points of the start level, 1 for 1%.
- Two Spreads From Coupon: only one Spread can take the Coupon's rest.
- A Coupon the rows cannot pay: it is raised or lowered to what the payoff pays, with a note.
- A payoff that keeps rising with no Call or Futures above it: add a Call at the top kink or press Positions From Payoff.
- Two automatic Puts, or two automatic Calls, at one strike: merge them.
- A Slope's Upper left at 85% when the slope should run without limit: clear Upper for No Limit.
- Expecting the order of the rows to matter: it does not; the rows add up.

## What Can And Cannot Be Replicated

Can: any payoff of the index's level at maturity, or the average of such payoffs over the observation expiries, on one underlying (Nifty or Sensex): calls, puts, spreads, ranges, digitals, ladders, barriers observed only at maturity, twin wins, bonus certificates, reverse convertibles, airbags, leveraged or partial protection, capped or uncapped, with any number of kinks and jumps of either sign.

| Cannot Be Replicated | Why | Nearest Replicable Approximation |
|---|---|---|
| Autocall, early redemption | Pays at an earlier date, depending on the path | None exact; price each call date as a digital at that expiry in its own sheet |
| Knock-in or knock-out barrier watched every day | Depends on every close, not the final one | The same barrier observed only at maturity, as a Step |
| Lookback | Pays on the highest or lowest level reached | None exact; averaging over many expiries softens the path |
| Cliquet, ratchet | Locks in gains period by period | None exact |
| Worst-of, best-of, baskets | Needs more than one underlying | None in this sheet: one index only |
| Memory coupons | A missed coupon is paid later, depending on the path | Coupons at maturity only, as Steps |
| Range accrual | Accrues per day inside a range | A range at maturity, as two Steps, or averaged over the expiries |

## Corrections: What A Bad Entry Becomes

A value that breaks a rule is corrected when you leave the field, to the nearest valid value, with a note under the field until it is edited again. No popup opens. Run Simulation corrects whatever is still broken across fields, then runs. An empty field is never filled.

| Entry | Becomes | Note, For Example |
|---|---|---|
| Below zero on a field that must be positive | Its absolute value | Made Positive, 76,835.78 |
| A decimal in a whole number field | Rounded | Rounded To A Whole Number, 1,940 |
| A Hedge Strike off its 100 steps | The nearest 100 | Rounded To The Nearest 100, 77,400 |
| Above the maximum | The maximum | Lowered To The Maximum, 100.000% |
| Below the minimum, where the minimum is allowed | The minimum | Raised To The Minimum, 0.000% |
| Zero on a positive-only field | Its Default Values value | Set To The Default, 100.000% |
| A Valuation Date after today | Today | Moved To Today, 28-Oct-2026 |
| An expiry off its month's last expiry weekday, or out of order | The nearest valid expiry | Moved After Expiry 1, 25-Apr-2030 |
| A Tenor short of the last expiry | The days to it | Raised To Reach Expiry 6, 1,737 |
| A row's Upper at or below its Lower | One point above the Lower | Raised Above Lower, 128.000% |
| A Step's Band past its Level | One point below the Level | Lowered Below The Level, 84.00 |
| A row under one rupee point wide | One point wide | Widened To One Point, 100.0094% |
| A Coupon the rows cannot pay | What the payoff pays, or just above what the other rows pay | Set To What The Payoff Pays, 82.000% |
| A Buy Or Sell against the payoff | The side the payoff needs | Set To Sell, The Payoff Needs It |

Not corrected: text that is no number or no date goes back to its last value with a popup; an empty required field, a kink with no position, two automatic positions of one type at one strike, an unbounded payoff with no Call or Futures, and two Spreads From Coupon are listed by Run Simulation with their fix.

## Checks That Stop A Run

| Code | Rule | Fix |
|---|---|---|
| positions-empty-payoff-empty | Neither rows nor positions | Add a row and press Positions From Payoff, or add a position with its quantity typed |
| payoff-leg-missing | A kink with no position | Add the position it names, or press Positions From Payoff |
| leg-duplicate | Two automatic positions of one type at one strike | Merge them |
| payoff-unbounded | A top slope with no Call or Futures above it | Add a Call at the top kink or a Futures position |
| row-participation-derived | Two Spreads From Coupon, or one with no Coupon | Type one participation, or the Coupon |
| leg-count, row-count | More than 100 positions or rows | Remove some |
| leg-zero (warning) | A position at no kink, priced at 0 | Remove it, or type its quantity |
| payoff-book-gap (warning) | Typed quantities move the book off the payoff | Turn the Override off, or match the rows |
| loss-cap (warning) | The payoff passes −100% before a 90% fall | Floor the payoff with a Slope, or accept it |

## Desk Rules And The Reference Workbooks

| Rule | Default | As The Workbooks Do It |
|---|---|---|
| Forward Growth Rule | Valuation month Fwd Sell rate | Per expiry as Day 1 O26 (workbooks 1, 2, 5, 6); each expiry's rate as it is (3, 4) |
| Rate Cap While Selling Forward | Last curve point | Buying cap + 0.5% (all six) |
| Margin Rule | MTM 0% row | Delta × Spot × Rate (1, 2); Fixed % Of Notional (3, 4); As A Cost (5, 6) |
| Start Level | Round up to 100 | Round down plus an offset: QUOTIENT(spot, 100) × 100 + 100 |
| Rupee Strikes | Whole points | Unrounded (workbook 5) |

Three agreed decisions, each a named test. The Nifty Ranger is priced exactly as its rows say: the Slope of −1 from 145% takes the 72% Coupon to 0 near 217% and the client loses principal above it, to −83% from 300%. The Range Bound Magnifier below −80% follows its option book, −55% at −100%; its Product Description formula rises again there, a spreadsheet artefact. PIP grows its premium at the Premium Growth Rate; the workbook's NBFC rate there is a typo.

## Worked Examples: The Six Reference Workbooks

Each workbook's product as Payoff Terms rows, at its own start level. The kinks and quantities are the workbook's own Pricer row 47, and its payoff matches the workbook's Product Description at every level, tested from 0% to 300% in 0.5% steps.

### 3 Yr Protected Call, 23-Jun-2020

40% on the plateau above 107%; below it the return falls 1.6 per point to a 100% loss at 19.5%.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 19.5% To 107%, Slope 1.6 |

Anchor: Return On The Top Plateau 40%.

Kinks: 107% Sell 1.6 · 19.5% Buy 1.6.

Positions: Put At 107%: Sell 1.6 · Put At 19.5%: Buy 1.6.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -51.2% | -19.2% | -3.2% | 4.8% | 12.8% | 28.8% | 36.8% | 40% | 40% | 40% | 40% | 40% | 40% | 40% | 40% |

### 3 Yr Accelerator, 23-Jun-2020

1:1 from 100% to 113%, then the rest of the 60% Coupon to 121%; 20% protection, 1.2 below 80% to a floor at 16.67%.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 113%, Participation 1 |
| Row 2 | Spread 113% To 121%, Participation From Coupon |
| Row 3 | Step At 80%, Band 2, Size 24% |
| Row 4 | Slope 0% To 80%, Slope 1.2 |
| Row 5 | Slope 0% To 16.6667%, Slope -1.2 |

Anchor: Return At Start Level 0%. Coupon: 60%.

Kinks: 121% Sell 5.875 · 113% Buy 4.875 · 100% Buy 1 · 80% Sell 13.2 · 78% Buy 12 · 16.6667% Buy 1.2.

Positions: Put At 121%: Sell 5.875 · Put At 113%: Buy 4.875 · Put At 100%: Buy 1 · Put At 80%: Sell 13.2 · Put At 78%: Buy 12 · Put At 16.6667%: Buy 1.2.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -60% | -36% | 0% | 0% | 0% | 0% | 5% | 10% | 54.13% | 60% | 60% | 60% | 60% | 60% | 60% |

### 3 Yr Magnifier, 23-Jun-2020

A 0.01% first Spread, so the second takes the 50% Coupon from 100.01% to 111%; 20% protection at 1.1. At a start of 10,700 the first Spread is one rupee point wide, so 100% holds 1.07 units.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 100.01%, Participation 1 |
| Row 2 | Spread 100.01% To 111%, Participation From Coupon |
| Row 3 | Step At 80%, Band 2, Size 22% |
| Row 4 | Slope 0% To 80%, Slope 1.1 |
| Row 5 | Slope 0% To 9.0909%, Slope -1.1 |

Anchor: Return At Start Level 0%. Coupon: 50%.

Kinks: 111% Sell 4.5484 · 100.01% Buy 3.4784 · 100% Buy 1.07 · 80% Sell 12.1 · 78% Buy 11 · 9.0909% Buy 1.1.

Positions: Put At 111%: Sell 4.5484 · Put At 100.01%: Buy 3.4784 · Put At 100%: Buy 1.07 · Put At 80%: Sell 12.1 · Put At 78%: Buy 11 · Put At 9.0909%: Buy 1.1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -55% | -33% | 0% | 0% | 0% | 0% | 22.71% | 45.45% | 50% | 50% | 50% | 50% | 50% | 50% | 50% |

### PIP 3 Yr, 13-Oct-2021

Portfolio insurance: 4.4 times the fall from 100% to 80%, so 88% at 80% and below. Two Puts.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 80% To 100%, Slope -4.4 |

Anchor: Return At Start Level 0%.

Kinks: 100% Buy 4.4 · 80% Sell 4.4.

Positions: Put At 100%: Buy 4.4 · Put At 80%: Sell 4.4.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 88% | 88% | 88% | 88% | 66% | 44% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |

### 3 Yr Range Bound Magnifier, 13-Jul-2021

1:1 from 106% to 110%, the rest of the 59% Coupon to 112%; 30% of it given back from 135% to 140% by two real Calls; 20% protection at 1.25, then 0.25 below 70%.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 106% To 110%, Participation 1 |
| Row 2 | Spread 110% To 112%, Participation From Coupon |
| Row 3 | Step At 80%, Band 2, Size 25% |
| Row 4 | Slope 0% To 80%, Slope 1.25 |
| Row 5 | Slope 0% To 70%, Slope -1 |
| Row 6 | Spread 135% To 140%, Participation -6 |

Anchor: Return At Start Level 0%. Coupon: 59%.

Kinks: 140% Buy 6 · 135% Sell 6 · 112% Sell 27.5 · 110% Buy 26.5 · 106% Buy 1 · 80% Sell 13.75 · 78% Buy 12.5 · 70% Buy 1.

Positions: Call At 140%: Buy 6 · Call At 135%: Sell 6 · Put At 112%: Sell 27.5 · Put At 110%: Buy 26.5 · Put At 106%: Buy 1 · Put At 80%: Sell 13.75 · Put At 78%: Buy 12.5 · Put At 70%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -55% | -42.5% | -37.5% | 0% | 0% | 0% | 0% | 0% | 4% | 59% | 59% | 59% | 29% | 29% | 29% | 29% |

### Draft Hedging Sheet, 23-Jul-2019: Uncapped Accelerator

1.5 from 100% to 113%, 13.5 to the 60% Coupon at 116%, then flat to 160% and 1:1 with no upper limit above; 15% protection at 1.4.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 113%, Participation 1.5 |
| Row 2 | Spread 113% To 116%, Participation 13.5 |
| Row 3 | Step At 85%, Band 2, Size 21% |
| Row 4 | Slope 0% To 85%, Slope 1.4 |
| Row 5 | Slope 0% To 28.5714%, Slope -1.4 |
| Row 6 | Slope 160% To No Limit, Slope 1 |

Anchor: Return At Start Level 0%.

Kinks: 160% Buy 1 · 116% Sell 13.5 · 113% Buy 12 · 100% Buy 1.5 · 85% Sell 11.9 · 83% Buy 10.5 · 28.5714% Buy 1.4.

Positions: Call At 160%: Buy 1 · Put At 116%: Sell 13.5 · Put At 113%: Buy 12 · Put At 100%: Buy 1.5 · Put At 85%: Sell 11.9 · Put At 83%: Buy 10.5 · Put At 28.5714%: Buy 1.4.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -70% | -42% | -28% | 0% | 0% | 0% | 7.5% | 15% | 60% | 60% | 60% | 60% | 60% | 100% | 200% |

### Nifty Ranger Customized, 3-Feb

1:1 from 100% to 108%, 32 to the 72% Coupon at 110%, given back 1:1 from 145% until the 300% Call stops it; 20% protection at 1.4. As priced, the client loses principal from about 217%.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 108%, Participation 1 |
| Row 2 | Spread 108% To 110%, Participation 32 |
| Row 3 | Step At 80%, Band 2, Size 28% |
| Row 4 | Slope 0% To 80%, Slope 1.4 |
| Row 5 | Slope 0% To 28.5714%, Slope -1.4 |
| Row 6 | Slope 145% To 300%, Slope -1 |

Anchor: Return At Start Level 0%.

Kinks: 300% Buy 1 · 145% Sell 1 · 110% Sell 32 · 108% Buy 31 · 100% Buy 1 · 80% Sell 15.4 · 78% Buy 14 · 28.5714% Buy 1.4.

Positions: Call At 300%: Buy 1 · Call At 145%: Sell 1 · Put At 110%: Sell 32 · Put At 108%: Buy 31 · Put At 100%: Buy 1 · Put At 80%: Sell 15.4 · Put At 78%: Buy 14 · Put At 28.5714%: Buy 1.4.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -70% | -42% | 0% | 0% | 0% | 0% | 5% | 72% | 72% | 72% | 72% | 72% | 67% | 17% | -83% |

## Worked Examples: The Product Catalog

Products the desk may be asked for, at a start level of 10,000. Each is tested against its own formula from 0% to 300%.

### Capital Protected Call, Uncapped

0.8 times the rise, no cap, capital protected.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 100% To No Limit, Slope 0.8 |

Anchor: Return At Start Level 0%.

Kinks: 100% Buy 0.8.

Positions: Put At 100%: Buy 0.8 · Futures At 100%: Buy 0.8.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 4% | 8% | 16% | 20% | 24% | 32% | 40% | 80% | 160% |

### Capital Protected Call, Capped At 30%

1:1 up to 30%, capital protected.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 130%, Participation 1 |

Anchor: Return At Start Level 0%.

Kinks: 130% Sell 1 · 100% Buy 1.

Positions: Put At 130%: Sell 1 · Put At 100%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 5% | 10% | 20% | 25% | 30% | 30% | 30% | 30% | 30% |

### Twin Win At Maturity, 70% Barrier

The absolute return while the final level is at or above 70%; below it, the fall 1:1.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 70% To 100%, Slope -1 |
| Row 2 | Slope 100% To No Limit, Slope 1 |
| Row 3 | Step At 70%, Band 1, Size 60% |
| Row 4 | Slope 0% To 70%, Slope 1 |

Anchor: Return At Start Level 0%.

Kinks: 100% Buy 2 · 70% Sell 62 · 69% Buy 60.

Positions: Put At 100%: Buy 2 · Put At 70%: Sell 62 · Put At 69%: Buy 60 · Futures At 100%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -50% | 30% | 20% | 15% | 10% | 0% | 5% | 10% | 20% | 25% | 30% | 40% | 50% | 100% | 200% |

### Range Bound: 8% Between 90% And 110%

A digital range at maturity: 8% if the final level is from 90% to below 110%, else 0, capital protected.

| Row | Payoff Terms |
|---|---|
| Row 1 | Step At 90%, Band 1, Size 8% |
| Row 2 | Step At 110%, Band 1, Size -8% |

Anchor: Return At Start Level 8%.

Kinks: 110% Buy 8 · 109% Sell 8 · 90% Sell 8 · 89% Buy 8.

Positions: Put At 110%: Buy 8 · Put At 109%: Sell 8 · Put At 90%: Sell 8 · Put At 89%: Buy 8.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 8% | 8% | 8% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |

### Barrier Reverse Convertible, 70% Barrier At Maturity

A 10% coupon; below 70% at maturity the client also takes the whole fall.

| Row | Payoff Terms |
|---|---|
| Row 1 | Step At 70%, Band 1, Size 30% |
| Row 2 | Slope 0% To 70%, Slope 1 |

Anchor: Return At Start Level 10%.

Kinks: 70% Sell 31 · 69% Buy 30.

Positions: Put At 70%: Sell 31 · Put At 69%: Buy 30.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -90% | -40% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% |

### Bonus Certificate At Maturity

At least 20% while the final level is at or above 70%, the rise above 120% 1:1; below 70% the fall 1:1.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 120% To No Limit, Slope 1 |
| Row 2 | Step At 70%, Band 1, Size 50% |
| Row 3 | Slope 0% To 70%, Slope 1 |

Anchor: Return At Start Level 20%.

Kinks: 120% Buy 1 · 70% Sell 51 · 69% Buy 50.

Positions: Put At 120%: Buy 1 · Put At 70%: Sell 51 · Put At 69%: Buy 50 · Futures At 100%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -50% | 20% | 20% | 20% | 20% | 20% | 20% | 20% | 20% | 25% | 30% | 40% | 50% | 100% | 200% |

### Airbag

1:1 up to 50%; protected to 80%; below 80% the loss is cushioned to final ÷ 80% − 1.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread 100% To 150%, Participation 1 |
| Row 2 | Slope 0% To 80%, Slope 1.25 |

Anchor: Return At Start Level 0%.

Kinks: 150% Sell 1 · 100% Buy 1 · 80% Sell 1.25.

Positions: Put At 150%: Sell 1 · Put At 100%: Buy 1 · Put At 80%: Sell 1.25.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -37.5% | -12.5% | 0% | 0% | 0% | 0% | 5% | 10% | 20% | 25% | 30% | 40% | 50% | 50% | 50% |

### Step Up Ladder

5% at 100%, 10% at 110%, 15% at 120%: three digitals.

| Row | Payoff Terms |
|---|---|
| Row 1 | Step At 100%, Band 1, Size 5% |
| Row 2 | Step At 110%, Band 1, Size 5% |
| Row 3 | Step At 120%, Band 1, Size 5% |

Anchor: Return At Start Level 5%.

Kinks: 120% Sell 5 · 119% Buy 5 · 110% Sell 5 · 109% Buy 5 · 100% Sell 5 · 99% Buy 5.

Positions: Put At 120%: Sell 5 · Put At 119%: Buy 5 · Put At 110%: Sell 5 · Put At 109%: Buy 5 · Put At 100%: Sell 5 · Put At 99%: Buy 5.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 5% | 5% | 10% | 15% | 15% | 15% | 15% | 15% | 15% | 15% |

### Bearish Protected

2% plus 1.5 times the fall below 90%, capital protected.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 0% To 90%, Slope -1.5 |

Anchor: Return At Start Level 2%.

Kinks: 90% Buy 1.5.

Positions: Put At 90%: Buy 1.5.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 137% | 62% | 32% | 17% | 9.5% | 2% | 2% | 2% | 2% | 2% | 2% | 2% | 2% | 2% | 2% | 2% |

### Partial Protection 90%, 70% Uncapped Upside

At most a 10% loss; 0.7 times the rise, no cap.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope 90% To 100%, Slope 1 |
| Row 2 | Slope 100% To No Limit, Slope 0.7 |

Anchor: Return At Start Level 0%.

Kinks: 100% Sell 0.3 · 90% Buy 1.

Positions: Put At 100%: Sell 0.3 · Put At 90%: Buy 1 · Futures At 100%: Buy 0.7.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -10% | -10% | -10% | -10% | -10% | -10% | 0% | 3.5% | 7% | 14% | 17.5% | 21% | 28% | 35% | 70% | 140% |
