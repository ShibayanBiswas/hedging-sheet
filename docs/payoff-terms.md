# Payoff Terms And Option Positions

The Hedging Sheet prices any structured product from two independent lists: the payoff, as rows, and the option book that
replicates it, as positions. There is no product mode and no template. Today's G0 product and the old Custom Option Book are
two cases of the same model.

## The Inputs Page

| # | Section | What It Holds |
|---|---|---|
| 1 | Underlying And Market | Underlying, Valuation Date, Spot, Hedge Strike; the Start Level shown |
| 2 | Product Terms | Product Name, Notional, Tenor, Coupon (optional), Start Level Uplift, Rounding, Up Or Down, Offset, Round Rupee Strikes |
| 3 | Payoff Terms | Any number of Spread, Slope and Step rows, the anchor, and what they give: kinks, cash part, range, protection, 100% loss level, residual futures |
| 4 | Option Positions | 1 to 20 Puts, Calls or Futures in any order: strike, type, Buy Or Sell, quantity (automatic, or typed with Override), Bid Or Offer |
| 5 | Observation Expiries | As before |
| 6 | Rates | As before |
| 7 | Volatility | As before |
| 8 | Margin And Desk Terms | As before, plus the Margin Rule, the Forward Growth Rule and the Rate Cap While Selling Forward |

Steps open in that order: Product Terms once the Underlying and Valuation Date are in, Payoff Terms once Product Terms is, Option
Positions once every row is, Observation Expiries once there is a position and each is filled, then the last three together.

## Payoff Rows

Levels are % of the start level. Each row adds a slope over its range, and the rows add up.

| Row | Fields | Slope It Adds | Desk Meaning |
|---|---|---|---|
| Spread | Lower %, Upper %, Participation | Participation × (Upper − Lower) ÷ 100 × start ÷ (rupee Upper − rupee Lower) | An upside spread; a give-back when the participation is negative |
| Slope | Lower % (0 allowed), Upper % (blank is no limit), Slope | The slope, exactly | Decay, floor units (negative), an inverse participation, an uncapped rise |
| Step | Level %, Band (points), Size | Size × start ÷ (rupee Level − rupee (Level − Band)), on the band | The protection drop, protection × decay; a band of 1 in G0, 2 in the workbooks |
| Anchor | Return At Start Level, or Return On The Top Plateau | – | G0: 0 at the start level. A Protected Call: 40% on the plateau above 107% |

A Spread whose participation is blank takes what is left of the Coupon: the participation that makes the payoff's return at the
top of that spread equal the Coupon. For G0 that is Summary L10, (102.5% − 2%) ÷ 10% = 10.05. At most one Spread may be blank.

The Default Values product is G0 as rows: Spread 125→127 at 1, Spread 127→137 from the Coupon, Step at 85 with a 1 point band
and size 0.24, Slope 0→85 at 1.6 and Slope 0→70 at −1, anchored at 0 on the start level, with six automatic Puts.
`legacyPayoffRows` converts the older strike fields to these rows, so every older input prices the same book.

## The Units Rule

At each position's strike k: **units = slope above k − slope below k**, on the rupee strikes. A Put and a Call both change the
slope by +1 per unit across their strike, so the rule is the same for both. Positions at one strike share it:

- typed quantities first; the automatic position takes the rest;
- a Put and a Call: the Call takes the slope above every row less every other Call, the Put the rest, so no futures are left
  (the PIP pair at 100% gives the Call 0 and the Put 4.4; a straddle gives 1 and 1);
- two automatic positions of one type: `leg-duplicate`.

A Futures position takes the top slope the Calls leave. The futures left over, B, must be 0. When Calls sit where the payoff
wants Puts, every Call carries its parity futures leg, struck at its own strike and worth contracts × discount × (forward −
strike), so call plus futures is the put: today's G0 call strikes, unchanged. An unbounded payoff with no Call or Futures above it
is `payoff-unbounded`; Positions From Payoff adds the Futures position it needs.

The cash part A − 1 = V(1) − B − Σ units × payoff at the start level is what the pots pay on top of the book, and the goal
seek's target. For G0 it is the Coupon; with no payoff rows it is 0, as the Custom Option Book's was.

The Coupon, when typed, is checked against what the upside spreads pay at their top (or the top plateau with no Spread):
`coupon-exceeded` above, `coupon-unreachable` below. That return does not move when a give-back is replicated with Puts rather
than Calls, and in every saved workbook it equals the cash part.

**Positions From Payoff** fills one automatic Put per kink, and a Futures position at 100% when the payoff keeps rising. It is
a convenience, not a template: any position can then be changed.

## Desk Rules

Every default is today's behaviour, so G0 and G1 do not move.

| Rule | Default | Alternatives |
|---|---|---|
| Bid Or Offer, per position | The surface parameter | Bid, Offer. An Offer leg adds 'Pricing Params' column D to its vol bump |
| Forward Growth Rule | Valuation month Fwd Sell rate, H69 | Per expiry, the Day 1 O26 rule (workbooks 1, 2, 5, 6); per expiry rate as it is (workbooks 3, 4) |
| Rate Cap While Selling Forward | Last curve point | Buying cap + 0.5%, O2 = N2 + 0.5% (workbooks 1 to 6) |
| Margin Rule | MTM 0% row, −K16 ÷ notional | Delta × Spot × Rate (1, 2); Fixed % Of Notional (3, 4); As A Cost, AVERAGE(futures margin, outstanding ratio) × funding, in the product cost (5, 6) |
| Start Level | Round up to 100, offset 0 | Round down, plus an offset in points: QUOTIENT(spot, 100) × 100 + 100 |
| Rupee strikes | Rounded to whole points | Not rounded (workbook 5) |

## Checks And Corrections

| Code | Rule | Corrected At Run |
|---|---|---|
| `row-range` | Spread and Slope Upper above Lower; a Step's band ends above 0% | Yes: one point inside its pair |
| `rupee-width` | A Spread or Step at least one rupee point wide at the start level | Yes: widened to one point |
| `row-participation-derived` | One blank participation at most, and only with a Coupon | No |
| `coupon-unreachable`, `coupon-exceeded` | The Coupon against what the payoff pays | Yes: raised above the other rows, or set to what the payoff pays |
| `payoff-leg-missing` | A kink with no position: names the level and the units | No: add the position, or press Positions From Payoff |
| `leg-zero` (warning) | A position at no kink, priced at 0 | – |
| `leg-duplicate` | Two automatic positions of one type at one strike | No |
| `strike-side` | A typed side against the payoff's sign | Yes: the side the payoff needs |
| `payoff-unbounded` | Top slope left with no Call or Futures | No |
| `payoff-book-gap` (warning) | Typed quantities move the book off the payoff | – |
| `loss-cap` (warning) | The payoff passes −100% before a 90% fall | – |
| `leg-count`, `strike-positive`, `quantity` | 1 to 100 positions; strikes above 0% to 500%; a typed quantity above 0 | Strike and quantity: yes, into range |
| `positions-empty-payoff-empty` | Neither rows nor positions | No |

## Decisions

1. **The Nifty Ranger's rally loss** (workbook 6). The engine replicates exactly what the payoff rows say, with no judgement of the
   product. As priced, the Slope of −1 from 145% to 300% takes the 72% coupon to 0 at +117% and the client loses principal above
   that, to −83% from +200%. That is the workbook's book. Whether it is the product its notes describe (140%, 75%) is the desk's call.
2. An unbounded payoff with no Call or Futures above it is `payoff-unbounded`; Positions From Payoff adds the Futures position.
3. A Put and a Call at one strike split as above.
4. A Call where the payoff wants a Put keeps its parity futures leg, so it prices as the Put.
5. Bid Or Offer per position, the Forward Growth Rule, the Margin Rule and the rate cap rule default to today's behaviour.
6. The Step band, the Start Level rule and rupee rounding are fields, defaulting to today's.
7. Typed or stale workbook values are left out of the golden tests, each named in a comment.
8. The Coupon stays a typed, optional Product Term; the cash part A − 1 shows read-only under Payoff Terms.
9. **The Range Bound Magnifier below −80%** (workbook 4). The option book is the truth: below −80% the client keeps losing at
   0.25 per point, −55% at −100%. The workbook's Product Description formula rises again there (`MAX(-100%, 1.25p)` clips before
   the floor term is added, giving −30% at −100%); that is a spreadsheet artefact, not the product. The golden test compares the
   saved grid, which has no point below −80%, and skips the typed cells K32:K34 only where they disagree with the rows (they agree).
10. **PIP's premium growth** (workbook 3). Pricer O8 grows the premium pot at L8, the NBFC rate, where every other product uses
    M8, the Premium Growth Rate: a workbook typo. The app grows the premium at the Premium Growth Rate. The golden test feeds the
    NBFC rate as PIP's premium rate only to reproduce the workbook's saved values.

## Golden Tests Against The Six Workbooks

`tests/golden/wb1` to `wb6` read compact fixtures built from copies of the workbooks. Each feeds the workbook's own trade date,
spot, start level, expiries, notional, tenor, rates, costs, Bid Or Offer per leg, MarketData and Pricing Params, with its
forward growth rule and O2 = N2 + 0.5%, and checks:

| Level | Checked | Tolerance |
|---|---|---|
| 1 Structure | Start level, rupee strikes, units, sides and types, cash part A − 1 = Pricer C, B = 0, book against payoff, the Product Description grid | Strikes exact; units, cash part and gap 1e-12 |
| 2 Columns | Strike, spot, curve brackets, forward growth, discount yield, dividends, volatility and bump; forward, price and Greeks; contracts and option value per position | Rates and volatility 1e-9; price and bumped Greeks 1e-6 relative or 1e-4; delta 1e-6 relative |
| 3 Pots | E, G, I, K, Q, V, O, P, J and the IRR from the saved Inbuilt; then the goal seek | 1e-9 relative; solved Inbuilt 1e-9 |
| 4 Day 1 | Workbooks 3 and 4: the fair hedge row (N26:R26, H36:J36) and K26 from the Summary's vega | 1e-6 relative, rates 1e-9 |

Left out, each named in its test: workbook 1's external Product Description block and its D31 = 100; the older MTM sheets' typed
D columns (1, 2); Summary H9 and H10 (2, fed as levels); PIP's stale H8 (the re-solved 5.98381% is checked); the MTM E columns
typed by older runs (3, 4); the Day 1 inputs typed, with F3 not F2 × √365, so the exchange and stressed blocks and N8:N22; Summary
R10 typed (4, fed as the fixed share); workbook 5's floor put prices typed 5 (units, rates and volatility checked; the pots fed
the typed prices); workbook 5's stale H7 and H10 (the re-solved 7.83111%); workbook 6's stale Summary coupon and typed D17.
