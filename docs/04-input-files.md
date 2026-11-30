# 04 · Input Files

The desk uploads one file: the monthly vol surface. Use Upload Surface on Market Data or the header shortcut; a popup reports the result, and the next Run Simulation prices on it. Download Surface writes the active surface in the same layout, so the desk can edit it offline and upload it back. The sample file on Market Data has the same layout; `npm run build:samples` rebuilds it.

The forward Pricing Params grid, the Rate Curve and the Dividends sheets drive pricing and round trip through the file, but Market Data no longer shows them as tables.

The hosted app accepts files up to 4.5 MB. `npm run verify:vol-upload` builds the file from the built in seed, parses it back and checks every value.

## Vol Surface sheet

| Row or column | Content |
|---|---|
| Header row | Strike Change, Deep, then one Strike Change % per column, such as 55% to 150%. The Deep column may be left out |
| Strike rows | Nifty Strikes and Sensex Strikes: the reference price times the Strike Change, as formulas. A strike row's 100% cell is read as its index's Reference Price when the Surface Parameters sheet has none, as a desk workbook's MarketData N2; a row with no Nifty or Sensex label, such as that N2, is taken for the index whose current price it is nearer |
| One row per expiry | The expiry date, then a volatility in % points per column, such as 13.39 |

The Deep ₹500 strike always takes its row's 55% volatility, or the lowest column's when there is no 55%; Upload Surface says how many rows' Deep values it changed. A file with no Deep column, its expiry dates right before the 55% column as in the November 2026 surface, reads the same way, with nothing to report. A file with one Surface Parameters point, or none, keeps the desk's dated Pricing Params grid and sets that point's Volatility Bump and Forward Sell Rate from its month on, on Upload Surface and in `npm run bake:vol-surface` alike. On Market Data, expiry rows before the valuation date are hidden because no live leg reads them; they stay in the file.

## Surface Parameters sheet

Parameter and Value rows:

| Parameter | Example | Used For |
|---|---|---|
| Month | October 2026 | Label only |
| Reference Nifty Price | 23,995.95 | 100% anchor of the surface for Nifty: the level the desk marked the surface at |
| Reference Sensex Price | 76,835.78 | 100% anchor for Sensex, as for Nifty |
| Bid or Offer | Bid | Pricer row 34 |
| Volatility Bump | 0.00% | Pricer row 33 |
| Forward Sell Rate | 5.50% | Pricer row 28 |
| Dividend Bid or Offer Factor | 1.00 | Pricer row 30 |
| Rate Cap While Buying Forward | 6.80% | Pricer row 29 |
| Rate Cap While Selling Forward | 6.50% | Shown for reference; read from the last rate curve point |

Below them, the forward Pricing Params grid: Date, Volatility Bump, Incremental Margin, Full Margin, Margin Cost and Forward Sell Rate, from the valuation month on.

## Reference Prices

The Reference Nifty and Sensex Prices are the levels the desk marked the surface at, stored with it: from its file, on Upload Surface, or from the Surface Parameters editor. The app prices on them for the surface's own month and for a month it is carried into, since its volatilities were still marked at its own level. Only for an index the surface carries no price for, the Yahoo close on or before the 1st of the surface's own month stands in; it is shown and priced, never stored. Market Data says which each is: From The Surface, or Yahoo Close On The 1st, No Surface Price.

An upload whose file carries no Reference Price keeps the one stored with that month's surface, typed or uploaded, so it never swaps the desk's price for a Yahoo close; the upload preview names the source of each: From The File, Kept From This Month's Stored Surface, or the Yahoo close. Download Surface writes the stored prices only. The desk-side Reference Price typed on Market Data sits on top of all this, for this desk's runs only.

## Rate Curve sheet, optional

| Tenor In Years | Rate % | Linked To Premium Growth Rate |
|---|---|---|
| 0 | 6.5 | Yes |
| 1 | 6.5 | Yes |

Tenors are counted from the valuation date. Linked points follow the Premium Growth Rate input. Without this sheet the default curve is used: tenors 0, 1, 2, 3, 5, 7 and 10 years, all linked.

## Dividends sheet, optional

| Date | Implied Dividend In Index Points |
|---|---|

Future dates only. Nifty and Sensex books both price the points as entered, as every desk workbook does.

## Editing without a file

Market Data edits the surface cell by cell, with validation: each value must be above 0 and at most 200 % points. The Surface Parameters editor saves Bid or Offer, the Pricing Params scalars, the dividend factor, the buying cap and the rate curve tenors to this month in the desk database. For the desk month it also sets the surface's Reference Nifty and Sensex Prices: a change is saved with the surface here and on the Unwinding Calculator's active surface, as an edited grid is. Blank means none, and the Yahoo close on the 1st then stands in.
