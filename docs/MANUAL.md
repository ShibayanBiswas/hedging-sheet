# Hedging Sheet Guide

Structured Products In Plain Words, And How To Build Any Of Them On The Desk. The same text is the Guide page and the Guide PDF on the Logic Atlas, and the help behind every i on the Inputs page; all of it comes from `lib/manual/content.ts` and `lib/manual/field-help.ts`, so edit it there and run `npm run docs:manual`.

---

**Part 1 · Start Here.** Structured products in plain words, what the Hedging Sheet does with them, and your first product in five steps.

## How To Use This Guide

This guide is for anyone who prices, checks or explains the desk's structured products, whether this is your first day or your thousandth product. It starts in plain words and adds the desk's detail as it goes.

Every field on the Inputs page has an i beside it. Press it for the same help this guide gives, in a small popup: what the field is, an example, its typical value and limits, and what changes when you raise or lower it.

| Box | What It Holds |
|---|---|
| Tip | A shortcut, or a better way to do something. |
| Example | A worked number, in context. |
| Watch Out | A common mistake, and how to avoid it. |
| For The Desk | The technical detail. Skip it on a first read. |

## What Is A Structured Product?

A structured product is an investment whose return follows a stock market index, such as the Nifty or the Sensex, through a formula agreed on the first day. The client invests a sum for a fixed time, often three to five years. At the end they get back an amount that depends on where the index ends up, measured as a % of where it started.

> [!NOTE]
> **Example: The Desk's Default Accelerator, In Words**
>
> The client invests ₹1 crore for 1,940 days, about five years and four months. If the Sensex ends anywhere from 85% to 125% of where it started, they get their ₹1 crore back. If it ends at 137% or higher, they get their ₹1 crore back plus 102.5%: ₹2.025 crore in all. Between 125% and 137% the gain climbs steeply towards that.
>
> Below 85% they lose: 24% at once, then 1.6% more for every point lower, easing to 0.6% a point below 70%. The worst case is a loss of 90%.

How can the desk promise that? It splits the client's money into pieces, each with its own job:

- Most of it goes to an NBFC, a non-bank lender, as a deposit that grows at the NBFC Rate until maturity.
- Options on the index are bought and sold so that at maturity they pay, or take away, exactly the part of the return that depends on the index. Selling options brings in a premium, which also grows until maturity.
- Some cash sits with the exchange as margin, the deposit it asks for while the options are open; it grows too.
- Costs are paid, and the rest is the Inbuilt: the desk's share, set aside on day one.

**Where ₹100 Of Client Money Goes**, in round numbers from the default Accelerator:

| Pot | Day One, ₹ | Then |
|---|---|---|
| Deposit With The NBFC | 56.2 | NBFC Rate |
| Exchange Margin | 32.3 | Margin Growth Rate |
| Inbuilt, The Desk's Share | 9.1 | Kept On Day One |
| Costs | 2.4 | Paid On Day One |
| Option Premium Received | +51.9 | Premium Growth Rate |
| Paid At Maturity | 202.5 | Deposit, Grown 84.7, Premium, Grown 72.5, Margin, Grown 45.3 |

> [!IMPORTANT]
> **For The Desk**
>
> The notional is the mobilisation. The deposit with the NBFC, the option premium and the margin are the three pots; at maturity they grow to the Cash Part times the notional, and the goal seek solves the Inbuilt that makes them do so exactly. The picture's round numbers come from the default Accelerator on the built in surface; a live run gives its own.

## What Does This Sheet Do?

You describe the product; the Hedging Sheet works out how the desk delivers it, and what the desk can keep. In order, it:

1. **Reads The Payoff.** You describe what the client gets at maturity, as Payoff Terms rows.
2. **Builds The Option Book.** It finds where the payoff bends and the options each bend needs: the Option Positions.
3. **Prices Every Option.** Each option is priced from the volatility surface on Market Data, on every observation expiry: the Pricer tab.
4. **Solves The Inbuilt.** It finds the Inbuilt that lets the deposit, the premium and the margin grow to exactly what the payoff needs: the Summary Sheet.
5. **Plans The Hedge And The Margin.** It sizes the day one vega hedge and the margin under market stress: the Day 1 Vega Hedge and Mark To Market tabs.
6. **Writes It Up.** The Product Description sets out the client's return at every level, and every tab downloads as Excel or PDF.

| Tab | What It Shows |
|---|---|
| Inputs | The eight input steps, and Run Simulation. |
| Summary Sheet | The terms, the solved Inbuilt, the Greeks, the option legs and the vega hedge. |
| Pricer | Every option leg on every expiry: its strike, rates, volatility, price and Greeks. |
| Product Description | The client's return at every level, the pots and the internal rate of return. |
| Day 1 Vega Hedge | The hedge option the desk trades on day one, and its margin. |
| Mark To Market | The margin the book needs as the index moves from a 50% fall to a 20% rise. |
| Market Data | The volatility surface and the surface parameters every option is priced with. |
| Logic Atlas | How the product flows from the inputs to the outputs, and this Guide. |

## Your First Product In 5 Steps

1. **Choose How To Start.** Default Values fills the desk's default Accelerator with today's close and today's date; Blank Inputs starts every field empty.
2. **Pick The Index And The Date.** In Underlying And Market pick Nifty or Sensex and the Valuation Date. The spot is fetched for you.
3. **Set The Terms And The Dates.** In Product Terms set the Notional, the Tenor and the Coupon. In Observation Expiries set how many dates the index is read on, and when.
4. **Describe The Payoff.** In Payoff Terms add Spreads, Slopes and Steps until the Return Range and the Protection match the term sheet, then press Positions From Payoff.
5. **Run Simulation.** Check the Rates, the Volatility and the Desk Terms, then press Run Simulation. The Summary Sheet opens with the Inbuilt.

> [!TIP]
> **Tip**
>
> Each step opens once the one before it is filled. Press the i beside any field for what it means, an example and its limits.

> [!WARNING]
> **Watch Out**
>
> Only Run Simulation prices. Every change recomputes the kinks, the quantities and the Cash Part at once, but the output tabs keep the last run until you run again, and say Inputs Changed · Run Again.

---

**Part 2 · The Inputs, Step By Step.** Every field of the eight input steps: what it is, an example, its typical value and limits, and what moves when you change it.

## The Eight Input Steps

The Inputs page has eight steps, in this order. Each step opens once the one before it is filled. Blank Inputs starts every field empty; Default Values fills the desk's default Accelerator with the live close and today's date.

| Step | What It Does |
|---|---|
| 1 Underlying And Market | Pick the index the product follows and the day you are pricing it on. The app fetches the index level, and the product's 100% level is built from it. |
| 2 Product Terms | Set the size of the product, how long it lives and its headline Coupon. The Start Level fields set exactly how the 100% level is rounded from the spot. |
| 3 Observation Expiries | Choose the dates the index is read on to work out the client's return. Every option is split equally across these dates, and the return is their average. |
| 4 Option Positions | List the options the desk holds to deliver the payoff: Puts, Calls or Futures, bought or sold. Leave the quantities on Auto and they follow the Payoff Terms; Positions From Payoff fills the list for you. |
| 5 Payoff Terms | Describe what the client gets at maturity as simple pieces: Spreads, Slopes and Steps. The app finds where the payoff bends, the kinks, and how many options each bend needs. |
| 6 Rates | The rates the client's money and the desk's cash earn until maturity. Higher rates grow the pots faster, which leaves more room for the Inbuilt. |
| 7 Volatility | How much the index swings from day to day, fetched from NSE. It sizes the day one hedge and the stress test; each option's own volatility comes from the surface. |
| 8 Margin And Desk Terms | The desk's costs, the exchange margins and the settings of the stress test. Most products keep the defaults; change them only when the desk's terms change. |

> [!TIP]
> **Tip**
>
> Levels are % of the Start Level. A % field is typed in % points and shown with its % sign. A value that breaks a rule is corrected to the nearest valid one when you leave the field, with a note under it; text that is no number goes back to the last value with a popup.

> [!IMPORTANT]
> **For The Desk**
>
> Option Positions open once every expiry is in, and Payoff Terms with them: no position yet is fine, because Positions From Payoff fills them from the rows. Rates, Volatility and Margin And Desk Terms open once there is a position and every payoff row is filled. Every change recomputes the kinks, the quantities and the cash part at once; only Run Simulation prices.

## 1 Underlying And Market

**What This Step Does:** Pick the index the product follows and the day you are pricing it on. The app fetches the index level, and the product's 100% level is built from it.

#### Underlying

- **What It Is:** The stock market index the product follows: Nifty or Sensex. What the client gets back depends on where this index ends up.
- **Example:** Pick Sensex, and a product that pays one for one on the rise pays 10% when the Sensex ends 10% above where it started.
- **Typical Value:** Sensex in Default Values; otherwise the index the term sheet names.
- **App Limits:** Nifty or Sensex.
- **If You Raise Or Lower It:** Switching it changes the spot, the expiry day, the hedge strike rule and the volatility the options read, so every price moves. Nifty expiries fall on the last Tuesday of the month, Sensex expiries on the last Thursday.
- **Tip:** Pick it first: the spot, the expiries and the hedge strike all follow it.

#### Valuation Date

- **What It Is:** The day the product is priced on, usually today. Every count of days starts here: how long the money grows and how long each option has to run.
- **Example:** A Valuation Date of 01-Dec-2026 and a Tenor of 1,940 days put the maturity on 24-Mar-2032.
- **Typical Value:** Today in India, or the last close in Default Values.
- **App Limits:** A real date, today or earlier; a later date moves back to today.
- **If You Raise Or Lower It:** A later date shortens the life of every option and moves the month the forward rates are read from, so the default expiries move with it.
- **Tip:** Type 31-Oct-2026, 2026-10-31 or 31-10-2026, or pick the day from the calendar beside the field.

#### Spot

- **What It Is:** Today's level of the index, its last close. The product's 100% level, the Start Level, is built from it.
- **Example:** A Sensex spot of 82,000 with a 0.6% uplift gives a Start Level of 82,500: 82,492 rounded up to the next 100.
- **Typical Value:** The live close, fetched for you from Yahoo.
- **App Limits:** Above 0 To 1,000,000.
- **If You Raise Or Lower It:** A higher spot raises the Start Level and every strike in points, and moves the volatility each option reads, so the Inbuilt moves with it.
- **Tip:** Blank Inputs starts it empty: press Fetch to load the close. In Default Values the round arrow fetches it again.

#### Hedge Strike

- **What It Is:** The strike of the extra option the desk trades on day one to balance the book against swings in volatility, the vega hedge.
- **Example:** Sensex spot 82,000 times 1.006 is 82,492, rounded up to a hedge strike of 82,500. Nifty spot 26,120 plus 150 is 26,270, rounded up to 26,300.
- **Typical Value:** Auto: Nifty spot plus 150, Sensex spot times 1.006, each rounded up to the next 100.
- **App Limits:** Above 0 To 1,000,000, In Steps Of 100.
- **If You Raise Or Lower It:** It moves the Day 1 Vega Hedge and the margin that hedge needs, so the Inbuilt moves only a little. The client's payoff does not change.
- **Tip:** Typing a strike turns Auto off; tick Auto to follow the spot again.

#### Start Level

- **What It Is:** The index level that counts as 100%. Every strike and every return of the product is measured against it.
- **Example:** With a Start Level of 82,500, a strike of 85% sits at 70,125 points, and a final level of 90,750 is a rise of 10%.
- **Typical Value:** The spot plus the Start Level Uplift, rounded up to the next 100.
- **App Limits:** Calculated: set it through the Spot and the Start Level fields of Product Terms.
- **If You Raise Or Lower It:** A higher Start Level means the index has to rise further before the client earns the same return.

#### Fetched At

- **What It Is:** When the spot was last fetched, in India time.
- **Example:** A time from this afternoon says the spot is today's close; yesterday's time says it is a day old.
- **Typical Value:** The moment of the last fetch.
- **App Limits:** Read only.
- **If You Raise Or Lower It:** Nothing: it only shows how fresh the spot is.
- **Tip:** If it looks old, fetch the spot again before you price.

> [!IMPORTANT]
> **For The Desk**
>
> The Underlying sets the expiry weekday, the last Tuesday for Nifty and the last Thursday for Sensex, the hedge strike rule and the surface's Reference Price. The Valuation Date sets every day count, the forward month and the default expiries. The Spot sets the Start Level, every rupee strike and every option price.

## 2 Product Terms

**What This Step Does:** Set the size of the product, how long it lives and its headline Coupon. The Start Level fields set exactly how the 100% level is rounded from the spot.

#### Product Name

- **What It Is:** A name for the product, for your own reference. It titles the Product Description and the downloads.
- **Example:** 5 Yr Sensex Accelerator, Dec 2026.
- **Typical Value:** Structured Product in Default Values.
- **App Limits:** Any text, at most 120 characters.
- **If You Raise Or Lower It:** No number changes.

#### Notional In Crore

- **What It Is:** How much client money the product raises, in crore of rupees. Every rupee amount and every contract count scales with it.
- **Example:** 100 means ₹100 crore. With a Cash Part of 102.5% the pots must grow to ₹202.50 crore by maturity.
- **Typical Value:** 100 in Default Values.
- **App Limits:** Above 0 To 100,000.
- **If You Raise Or Lower It:** Doubling it doubles every rupee amount and contract count, while the Inbuilt as a % stays the same.
- **Tip:** Type crore, not rupees: 100, not 1,000,000,000.

#### Tenor In Days

- **What It Is:** How long the product lives, in calendar days from the Valuation Date to maturity.
- **Example:** 1,940 days is about 5 years and 4 months.
- **Typical Value:** 1,940 in Default Values.
- **App Limits:** From 1 To 7,300, Whole Numbers Only.
- **If You Raise Or Lower It:** A longer tenor gives the deposit and the premium more time to grow, so the Inbuilt rises; a shorter one lowers it.
- **Tip:** The last expiry must fall on or before maturity: a tenor short of it is raised to reach it, with a note.

#### Coupon

- **What It Is:** The headline return the client gets on top of their money back when the index does well enough. It is optional: a Spread set From Coupon, with Fill From Coupon under the rows, takes whatever the other rows leave of it.
- **Example:** Coupon 102.5% means the client gets back their money plus 102.5% if the target is met: in Default Values, if the index ends at 137% of the Start Level or higher.
- **Typical Value:** 102.5% in Default Values; blank when every Spread has its own participation.
- **App Limits:** From -100% To 1000%, or blank.
- **If You Raise Or Lower It:** A higher coupon pays the client more, so the book needs more options and the Inbuilt falls; a lower one raises the Inbuilt.
- **Tip:** A coupon the rows cannot pay is moved to what the payoff pays, with a note under the field.

#### Start Level Uplift

- **What It Is:** A small markup on the spot before it becomes the 100% level, so the product starts a little above today's index.
- **Example:** A spot of 82,000 with a 0.6% uplift is 82,492, which rounds up to a Start Level of 82,500.
- **Typical Value:** 0.6% in Default Values.
- **App Limits:** From 0% To 10%.
- **If You Raise Or Lower It:** A higher uplift raises the Start Level and every strike in points, so the index has to rise further to pay the client the same.

#### Start Level Rounding In Points

- **What It Is:** The step the Start Level is rounded to, in index points.
- **Example:** With 100, a spot plus uplift of 82,492 becomes 82,500; with 1 it stays 82,492.
- **Typical Value:** 100 in Default Values.
- **App Limits:** From 1 To 10,000, Whole Numbers Only.
- **If You Raise Or Lower It:** A bigger step can move the Start Level further from the spot plus uplift.

#### Start Level Rounds

- **What It Is:** Whether the Start Level rounds up or down to its step.
- **Example:** 82,492 rounds Up to 82,500, or Down to 82,400.
- **Typical Value:** Up; some older desk products round Down.
- **App Limits:** Up or Down.
- **If You Raise Or Lower It:** Down gives a lower Start Level, so the client needs a smaller rise for the same return.

#### Start Level Offset In Points

- **What It Is:** Points added to the Start Level, before or after the rounding.
- **Example:** An offset of 100 after rounding Down: 82,450 rounds down to 82,400, plus 100 is 82,500.
- **Typical Value:** 0 in Default Values.
- **App Limits:** From -100,000 To 100,000, Whole Numbers Only.
- **If You Raise Or Lower It:** A positive offset raises the Start Level by that many points, and every strike in points with it.

#### Start Level Offset Applies

- **What It Is:** Whether the offset is added after the Start Level is rounded, or to the spot before it is.
- **Example:** Nifty spot 26,120 with no uplift. After Rounding, Down to 100 with 100 points: 26,100 plus 100 is 26,200. Before Rounding, Up to 100 with 150 points: 26,270 rounds up to 26,300.
- **Typical Value:** After Rounding.
- **App Limits:** After Rounding or Before Rounding.
- **If You Raise Or Lower It:** Before adds the points first, so the rounding can carry the Start Level up to the next step.

#### Rupee Strikes

- **What It Is:** Whether each strike in points is rounded to a whole point, or kept exactly as the Start Level times the strike %.
- **Example:** A Start Level of 82,500 and a strike of 84.5% is 69,712.5 points: rounded to 69,713, or kept Unrounded.
- **Typical Value:** Whole Points; one older desk product keeps them Unrounded.
- **App Limits:** Whole Points or Unrounded.
- **If You Raise Or Lower It:** A very small change: the units of a Spread or a Step are spread over the rounded width.

> [!IMPORTANT]
> **For The Desk**
>
> The Start Level is the spot times one plus the uplift, rounded as these fields say. The older desk products round down to 100 and add 100 points after rounding, or add 150 points to the spot and round up to 100 before it. Rupee Strikes set every strike in points, and so the units of a Spread or a Step.

## 3 Observation Expiries

**What This Step Does:** Choose the dates the index is read on to work out the client's return. Every option is split equally across these dates, and the return is their average.

#### Number Of Expiry Dates

- **What It Is:** How many dates the index is read on. The client's return is the average of the payoff on these dates.
- **Example:** 6 dates, one each quarter: each date carries one sixth of every option.
- **Typical Value:** 6 in Default Values.
- **App Limits:** From 1 To 120, Whole Numbers Only.
- **If You Raise Or Lower It:** More dates average the return over a longer window, which softens a last minute rise or fall and changes every option's price.
- **Tip:** Use the plus and minus buttons, or type the number.

#### Hedge Option Expiry

- **What It Is:** Which of the expiries the day one vega hedge option uses.
- **Example:** With 6 expiries the median is Expiry 3; with 5 it is Expiry 3 too.
- **Typical Value:** The median expiry: the middle one, or the earlier of the two middle ones for an even count.
- **App Limits:** One of the expiries.
- **If You Raise Or Lower It:** It moves only the Day 1 Vega Hedge: a later expiry means a longer dated hedge option, which carries more vega, so fewer of them are needed.

#### Expiry

- **What It Is:** One date the index is read on. Each date moves to the last expiry day of its month: the last Tuesday for Nifty, the last Thursday for Sensex.
- **Example:** Type 01-Apr-2030 for a Sensex product and it moves to Thursday 25-Apr-2030, with a note under the date.
- **Typical Value:** In Default Values, the expiries of the months 41, 44, 47, 50, 53, 56 after the Valuation Date.
- **App Limits:** After the Valuation Date, each after the one before, on or before maturity.
- **If You Raise Or Lower It:** A later date gives the options more time to run, which usually makes them dearer; a date past maturity raises the tenor to reach it.
- **Tip:** Fill Expiry 1, then press Monthly From First Expiry or Quarterly From First Expiry for the rest, or paste a list with Bulk Edit.

> [!IMPORTANT]
> **For The Desk: Averaging**
>
> Each position is split equally over the expiries, 1 ÷ n at each, in two halves. The book then pays the average of the payoff at each date, which is exactly an average of returns, and the desk's strip hedge of a payoff on the average level. Any count from 1 to 120 and any spacing works.

## 4 Option Positions

**What This Step Does:** List the options the desk holds to deliver the payoff: Puts, Calls or Futures, bought or sold. Leave the quantities on Auto and they follow the Payoff Terms; Positions From Payoff fills the list for you.

#### Position

- **What It Is:** One line of the option book: an option or a futures contract the desk buys or sells to deliver the payoff.
- **Example:** Position 1: a Put at 137%, Sell 10.05 units.
- **Typical Value:** Six Puts in Default Values, at 137%, 127%, 125%, 85%, 84% and 70%.
- **App Limits:** 1 To 100 positions, in any order.
- **If You Raise Or Lower It:** Each position adds a leg on the Pricer and moves the premium, the Greeks and the hedge.
- **Tip:** Press Positions From Payoff to build the whole book from the payoff rows in one go.

#### Strike %

- **What It Is:** The level where the option starts to pay, as a % of the Start Level.
- **Example:** A Put at 85% on a Start Level of 82,500 pays when the index ends below 70,125.
- **Typical Value:** Where the payoff bends: each kink the Payoff Terms list.
- **App Limits:** Above 0% To 500% of the Start Level.
- **If You Raise Or Lower It:** Moving a strike moves where the payoff bends. With Auto quantities, a strike away from every kink gets no quantity.
- **Tip:** Type the % here or the points in Level In Points: either one sets the other.

#### Level In Points

- **What It Is:** The same strike in index points: the Start Level times the Strike %.
- **Example:** 85% of a Start Level of 82,500 is 70,125 points.
- **Typical Value:** Shown for every strike once the spot is in.
- **App Limits:** Typing points sets the Strike % to 4 decimals.
- **If You Raise Or Lower It:** The same as moving the Strike %: they are one number in two units.

#### Put, Call Or Futures

- **What It Is:** The kind of contract. A Put pays when the index ends below its strike, a Call when it ends above it, and a Futures moves one for one with the index.
- **Example:** One unit of a Put at 85% pays 5% of the Start Level if the index ends at 80%.
- **Typical Value:** Put in Default Values. A Put and a Call both bend the payoff by the same amount at their strike, so either can sit at a kink.
- **App Limits:** Put, Call or Futures.
- **If You Raise Or Lower It:** A Call where the payoff wants a Put carries its own futures, so the product pays the same: the Pricer shows other prices, the totals do not change.

#### Buy Or Sell

- **What It Is:** Whether the desk buys the position or sells it. With Auto quantities the side follows the payoff.
- **Example:** Above 137% the default payoff stops rising, so the desk sells there: Sell 10.05.
- **Typical Value:** Follows the payoff: Buy where the payoff turns steeper as the index rises, Sell where it turns flatter.
- **App Limits:** Buy or Sell.
- **If You Raise Or Lower It:** A side against the payoff is set back to the side the payoff needs, with a note.
- **Tip:** To hold a side of your own, turn Override on and type the quantity.

#### Quantity

- **What It Is:** How many units of the option the desk holds for each Start Level of notional. On Auto it is how much the payoff's slope changes at the strike.
- **Example:** At 127% the default payoff goes from a slope of 1 below to 10.05 above, so the desk buys 9.05 units there.
- **Typical Value:** Auto, following the payoff.
- **App Limits:** Above 0 To 1,000 units when typed.
- **If You Raise Or Lower It:** More units make the payoff steeper at that strike and cost more premium. A typed quantity that does not match the payoff is warned under Payoff Terms.

#### Override

- **What It Is:** Auto lets the quantity follow the payoff; Typed lets you type your own.
- **Example:** With no payoff rows, turn it on for every position and type each quantity: the positions are then the product.
- **Typical Value:** Auto.
- **App Limits:** Auto or Typed.
- **If You Raise Or Lower It:** A typed quantity stays as typed even when the payoff changes.

#### Bid Or Offer

- **What It Is:** Which side of the market this one leg is priced on. Bid is the price the desk could sell at, Offer the price it could buy at.
- **Example:** Surface uses the Bid Or Offer set with the surface on Market Data; Offer prices this leg at the Offer instead.
- **Typical Value:** Surface.
- **App Limits:** Surface, Bid or Offer.
- **If You Raise Or Lower It:** It moves this leg's price through its rate cap and its dividend factor; on Offer the leg also takes the surface's volatility add-on.

> [!TIP]
> **Tip: Positions From Payoff And Bulk Edit**
>
> Positions From Payoff puts one automatic Put at each kink, and a Futures position when the payoff keeps rising. It needs every row filled, replaces the positions, and sits under the Payoff Terms rows too. Bulk Edit pastes 1 to 100 lines of Level %, then Put, Call or Futures, then Buy Or Sell and Quantity, and also replaces the positions.

> [!IMPORTANT]
> **For The Desk**
>
> The Quantity is in units per Start Level of notional. Automatic is the change in the payoff's slope at the strike, measured on the rupee strikes. A Call where the payoff wants a Put carries its parity futures, so it pays as the Put. Bid Or Offer moves the leg's rate cap, its dividend factor and its volatility add-on.

## 5 Payoff Terms

**What This Step Does:** Describe what the client gets at maturity as simple pieces: Spreads, Slopes and Steps. The app finds where the payoff bends, the kinks, and how many options each bend needs.

Any number of rows, up to 100, in any order and independent of the positions. Each row adds a slope over a range of levels and the rows add up, so they may overlap.

#### Row

- **What It Is:** One piece of the payoff. The rows add up, so their order does not matter.
- **Example:** Row 1 pays 2% between 125% and 127%, Row 2 the rest of the Coupon between 127% and 137%: together they climb to 102.5%.
- **Typical Value:** Five rows in Default Values.
- **App Limits:** Up to 100 rows, in any order, and they may overlap.
- **If You Raise Or Lower It:** Each row bends the payoff at its ends, and each bend becomes a position.
- **Tip:** The arrow moves a row up only to read the rows in order; the cross removes it.

#### Spread, Slope Or Step

- **What It Is:** A Spread pays a set amount across a range of levels. A Slope adds a steady rise or fall across a range. A Step is a sudden jump at one level.
- **Example:** Spread From 125% To 127% at a Participation of 100%: the client gains 2% as the index goes from 125% to 127% of the Start Level.
- **Typical Value:** A new row in Default Values: a Spread from 100% to 110% at 100%, a Slope from 0% to 85% at 100%, or a Step at 85%, 1% wide, with a Jump of 24%.
- **App Limits:** Spread, Slope or Step.
- **If You Raise Or Lower It:** Changing the kind keeps what the row pays where it can, and moves its bends.

#### Range

- **What It Is:** Where the row acts, as % of the Start Level. A Spread or a Slope runs From one level To another; a Slope left without a To runs with No Limit. A Step jumps At one level, spread over a Width of % points just below it.
- **Example:** A Step At 85% with a Width of 1% moves the return between 84% and 85%.
- **Typical Value:** In Default Values, From 125% To 127% for the first Spread, and At 85% with a Width of 1% for the Step.
- **App Limits:** Above 0% To 500% of the Start Level; a Slope may start at 0%; To above From; a Width above 0% that ends above 0%.
- **If You Raise Or Lower It:** Moving a level moves a bend of the payoff, and the position at that bend. A narrower Width makes a Step sharper and needs more units at its two ends.
- **Tip:** A common mistake: the Width is in % points of the Start Level, 1% for one point, not in index points.

#### Amount

- **What It Is:** How much the row pays, as % of the index's move. Participation is the client's share of the rise inside a Spread; From Coupon in its place means the Spread takes whatever the Coupon leaves after the other rows, worked out so the rows pay the Coupon at the Spread's top; Fill From Coupon under the rows sets it. Slope is the gain or loss for each % the index moves. Jump is how far a Step moves the return.
- **Example:** A Participation of 100% across 125% to 127% pays 2%. A Slope of 160% below 85% loses 1.6% for every 1% the index falls. A Jump of 24% at 85% is a 24% drop just below 85%.
- **Typical Value:** In Default Values, a Participation of 100%, a Slope of 100% and a Jump of 24%.
- **App Limits:** From -100 To 100 for a Participation or a Slope; From -10000% To 10000% for a Jump.
- **If You Raise Or Lower It:** A bigger amount pays the client more, so the book buys more options and the Inbuilt falls.
- **Tip:** Typing a participation over From Coupon makes it the row's own. A common mistake: the Jump is the size of the move, not the level it falls to; 24% is a fall from 0% to −24%.

#### Pays

- **What It Is:** What the row adds to the client's return across its range, read out from the Start Level: a row above 100% as the index rises through it, a row below 100% as it falls through it.
- **Example:** Spread 127% To 137% From Coupon pays 100.5%: the 102.5% Coupon less the 2% the Spread below it pays. The Step at 85% pays −24%: the client loses 24% as the index falls past 85%.
- **Typical Value:** A Spread pays its participation times its width, a Slope its slope times its width, a Step its jump.
- **App Limits:** Read only; a Slope with No Limit shows No Limit.
- **If You Raise Or Lower It:** It follows the row's own numbers.
- **Tip:** The line under the rows adds them up at their top and checks them against the Coupon.

#### Payoff Anchor

- **What It Is:** What fixes the height of the payoff: the client's return when the index ends at the Start Level, or the return on the flat top above every row.
- **Example:** Return At Start Level 0%: if the index ends exactly where it started, the client gets their money back, no more and no less.
- **Typical Value:** Return At Start Level.
- **App Limits:** Return At Start Level or Return On The Top Plateau.
- **If You Raise Or Lower It:** Pick the one the term sheet states; the number beside it then lifts or lowers the whole payoff.

#### Return At The Anchor

- **What It Is:** The client's return at the anchor, in %. It lifts or lowers the whole payoff by the same amount everywhere.
- **Example:** Return At Start Level 2%: the client gets 2% even if the index ends flat, and 2% more at every other level.
- **Typical Value:** 0% in Default Values.
- **App Limits:** From -100% To 1000%.
- **If You Raise Or Lower It:** A higher return pays the client more everywhere, so the Inbuilt falls.

#### Cash Part

- **What It Is:** The part of the payoff paid in cash at maturity rather than by the options: what the deposit, the premium and the margin together must grow to.
- **Example:** A Cash Part of 102.5% on ₹100 crore means the pots must grow to ₹202.50 crore by maturity.
- **Typical Value:** The Coupon, for the default Accelerator.
- **App Limits:** Read only.
- **If You Raise Or Lower It:** A higher Cash Part leaves less for the desk, so the Inbuilt falls.

#### Return Range

- **What It Is:** The best and the worst return the payoff can give, for a final level from 0% to 500% of the Start Level.
- **Example:** 102.50% · −90.00%: at best the client gets 102.5%, at worst they lose 90%.
- **Typical Value:** 102.50% · −90.00% in Default Values.
- **App Limits:** Read only; No Limit when the payoff keeps rising.
- **If You Raise Or Lower It:** Check it against the best and the worst case the term sheet promises.

#### Protection

- **What It Is:** How far the index can fall below the Start Level before the client's return drops below what it is at the Start Level.
- **Example:** Protection of 15%: the client gets at least their money back while the index ends above 85%.
- **Typical Value:** 15% in Default Values.
- **App Limits:** Read only.
- **If You Raise Or Lower It:** Move the Step's Level or the top of the falling Slope to change it.

#### Level Of A 100% Loss

- **What It Is:** The index level at which the client would lose all of their money.
- **Example:** Never: in Default Values the client keeps at least 10% of their money even if the index falls to 0.
- **Typical Value:** Never in Default Values.
- **App Limits:** Read only.
- **If You Raise Or Lower It:** A level above 10% of the Start Level is warned: the client could lose everything before a 90% fall.

> [!IMPORTANT]
> **For The Desk: The Three Kinds Of Row**
>
> | Row | What It Pays | Kinks | Default Values |
> |---|---|---|---|
> | Spread | Its Participation times its width, To less From, in % points; a participation from −10,000% to 10,000%, negative for a give-back, or From Coupon for one Spread | One at each end | From 100% to 110% at 100% |
> | Slope | Its Slope from From to To exactly; a blank To is an uncapped rise or fall | One at each end | From 0% to 85% at 100% |
> | Step | A Jump at its At level, spread over its Width of % points below it, of either sign | Two, at At and at At less Width: a digital | At 85%, Width 1%, Jump 24% |
>
> The line under the rows adds them up at their top against the Coupon. The Kinks line under the fields lists each level where the slope changes and the units it needs: the quantity of the position there. Cash Part is the goal seek's target. A Slope of 100% is one unit of slope: the return moves 1% for each 1% the index moves.

## 6 Rates

**What This Step Does:** The rates the client's money and the desk's cash earn until maturity. Higher rates grow the pots faster, which leaves more room for the Inbuilt.

#### NBFC Rate

- **What It Is:** The rate the client's money earns while it sits with the NBFC, a non-bank lender, until maturity. Most of the money goes here.
- **Example:** ₹90 crore at 8% for 1,940 days grows to about ₹135.5 crore.
- **Typical Value:** 8% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate grows the deposit faster, so the Inbuilt rises; a lower one lowers it. On a five year product it moves the Inbuilt more than any other rate.

#### Premium Growth Rate

- **What It Is:** The rate the option premium grows at until maturity. The rate curve's linked points follow it, so it also moves the rates the options are priced with.
- **Example:** A Forward Sell Rate of 6.6% plus a Premium Rate Spread of 1% gives 7.6%.
- **Typical Value:** Auto: this month's Forward Sell Rate plus the Premium Rate Spread, both from Market Data.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate grows the premium faster and moves the linked rate curve; in the default Accelerator the Inbuilt rises.
- **Tip:** Typing a rate turns Auto off; tick Auto to link it again.

#### Margin Growth Rate

- **What It Is:** The rate the cash set aside as exchange margin earns until maturity.
- **Example:** ₹32 crore of margin at 6.579% grows for the whole tenor beside the deposit.
- **Typical Value:** 6.579% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate grows the margin pot faster, so the Inbuilt rises.

> [!IMPORTANT]
> **For The Desk**
>
> The Premium Growth Rate is linked to the valuation month's Forward Sell Rate plus the Premium Rate Spread, as the desk has always set it: 6.6% plus 1% is 7.6% for November 2026. Typed over, it stays as typed; Auto links it again. The rate curve's linked points follow it.

## 7 Volatility

**What This Step Does:** How much the index swings from day to day, fetched from NSE. It sizes the day one hedge and the stress test; each option's own volatility comes from the surface.

#### Daily Volatility

- **What It Is:** How much the index typically moves in a day, from NSE's daily volatility file, FOVOLT.
- **Example:** 0.88% a day is about 16.8% a year: 0.88% times the square root of 365.
- **Typical Value:** Fetched from NSE for the Valuation Date; usually between 0.5% and 1.5%.
- **App Limits:** Above 0% To 10%.
- **If You Raise Or Lower It:** A higher volatility makes the stress move bigger, which raises the margin and lowers the Inbuilt a little. The options themselves read their volatility from the surface, not from here.
- **Tip:** Typing it marks it Edited.

#### Annual Volatility

- **What It Is:** The same volatility on a yearly scale: the Daily Volatility times the square root of 365, about 19.1.
- **Example:** 16.8% a year is 0.88% a day.
- **Typical Value:** About 10% to 28% for Nifty and Sensex.
- **App Limits:** Above 0% To 191.05%.
- **If You Raise Or Lower It:** Typing it sets the Daily Volatility: the two always agree.

> [!IMPORTANT]
> **For The Desk**
>
> The Daily Volatility is NSE FOVOLT for the date; when the file cannot be read, FOVOLT's own rule is run on the Yahoo closes. It drives the Day 1 vega hedge and the stress moves. Each leg's own volatility comes from the surface on Market Data, plus the bump; the Pricer tab can override a leg's.

## 8 Margin And Desk Terms

**What This Step Does:** The desk's costs, the exchange margins and the settings of the stress test. Most products keep the defaults; change them only when the desk's terms change.

#### Transaction Cost

- **What It Is:** The desk's cost of setting the product up, as a % of the notional, taken out on day one.
- **Example:** 2.25% of ₹100 crore is ₹2.25 crore.
- **Typical Value:** 2.25% in Default Values.
- **App Limits:** From 0% To 20%.
- **If You Raise Or Lower It:** Each 1% more cost lowers the Inbuilt by about 1%.

#### Issuance Cost

- **What It Is:** The cost of issuing the product, as a % of the notional, taken out on day one.
- **Example:** 0.13% of ₹100 crore is ₹13 lakh.
- **Typical Value:** 0.13% in Default Values.
- **App Limits:** From 0% To 20%.
- **If You Raise Or Lower It:** Each 1% more cost lowers the Inbuilt by about 1%.

#### Margin Cost

- **What It Is:** A cost of the margin charged up front, as a % of the notional, taken out on day one.
- **Example:** 1% of ₹100 crore is ₹1 crore.
- **Typical Value:** 0% in Default Values.
- **App Limits:** From 0% To 20%.
- **If You Raise Or Lower It:** Each 1% more cost lowers the Inbuilt by about 1%. Under the As A Cost rule it is not used: that rule works the margin's cost out from the book.

#### Exposure Margin

- **What It Is:** The exchange's extra margin on the day one hedge options, as a % of their value at the index level.
- **Example:** 5% on 12,800 hedge options at 82,500 is about ₹5.3 crore.
- **Typical Value:** 5% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate raises the margin, so less goes to the NBFC and the Inbuilt falls.

#### Futures Margin

- **What It Is:** The margin on the futures the desk holds against the book's sensitivity to the index, as a % of their value.
- **Example:** 20% on futures worth ₹50 crore is ₹10 crore of margin.
- **Typical Value:** 20% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate raises the margin, so the Inbuilt falls.

#### Exchange Forward Rate

- **What It Is:** The growth rate used to value the day one hedge option as the exchange values it today, for its margin.
- **Example:** 3.48% grows the index forward at 3.48% a year in that valuation.
- **Typical Value:** 3.48% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** It moves the hedge's margin only. In the default Accelerator a higher rate raises the margin and lowers the Inbuilt a little.

#### Exchange Discount Rate

- **What It Is:** The rate used to discount the day one hedge option's value as the exchange values it today, for its margin.
- **Example:** 3.48% discounts the option's payoff back to today at 3.48% a year.
- **Typical Value:** 3.48% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** It moves the hedge's margin only. In the default Accelerator a higher rate raises the margin slightly.

#### Stressed Forward Rate

- **What It Is:** The growth rate used to value the day one hedge option after the stress move, for its margin.
- **Example:** 3.48% grows the stressed index forward at 3.48% a year.
- **Typical Value:** 3.48% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** It moves the hedge's margin only. In the default Accelerator a higher rate lowers the margin and raises the Inbuilt a little.

#### Stressed Discount Rate

- **What It Is:** The rate used to discount the day one hedge option's value after the stress move, for its margin.
- **Example:** 3.48% discounts the stressed value back to today at 3.48% a year.
- **Typical Value:** 3.48% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** It moves the hedge's margin only. In the default Accelerator a higher rate lowers the margin slightly.

#### Shock Sigmas

- **What It Is:** How many typical daily moves the stress test drops the index by.
- **Example:** 6 sigmas over 2 days at 0.88% a day is a fall of about 7.5%: 6 times 0.88% times the square root of 2.
- **Typical Value:** 6 in Default Values.
- **App Limits:** Above 0 To 20.
- **If You Raise Or Lower It:** More sigmas make a bigger shock, which raises the margin and lowers the Inbuilt.
- **Tip:** The shock must stay under 100%: the sigmas times the Daily Volatility times the square root of the days.

#### Shock Days

- **What It Is:** Over how many days the stress move happens.
- **Example:** 2 days at 6 sigmas and 0.88% a day is a fall of about 7.5%.
- **Typical Value:** 2 in Default Values.
- **App Limits:** From 1 To 30, Whole Numbers Only.
- **If You Raise Or Lower It:** More days make a bigger shock, which raises the margin and lowers the Inbuilt.

#### Volatility Multiplier

- **What It Is:** How much the volatility is raised in the stress test.
- **Example:** 1.25 turns an annual volatility of 16.8% into 21%.
- **Typical Value:** 1.25 in Default Values.
- **App Limits:** Above 0 To 10.
- **If You Raise Or Lower It:** A higher multiplier makes the stressed hedge dearer, which raises the margin and lowers the Inbuilt.

#### Margin Rule

- **What It Is:** How the cash the desk keeps aside as margin is sized. The first choice reads the Mark To Market tab at no market move, its 0% row; Delta × Spot × Rate takes the book's exposure to the index times the Margin Rate; Fixed % Of Notional takes a set share; As A Cost keeps no margin and charges its cost to the product instead.
- **Example:** Fixed % Of Notional at 30% sets ₹30 crore of ₹100 crore aside as margin.
- **Typical Value:** The first choice, the Mark To Market tab's 0% row.
- **App Limits:** One of the four rules.
- **If You Raise Or Lower It:** The more margin a rule sets aside, the less goes to the NBFC, and the lower the Inbuilt.
- **Tip:** Each rule shows only the rates it reads.

#### Margin Rate

- **What It Is:** The rate the chosen margin rule reads: the margin on each rupee of index exposure under Delta × Spot × Rate, or the share of the notional under Fixed % Of Notional, where it is called Margin Share Of Notional.
- **Example:** Margin Share Of Notional 30% on ₹100 crore sets ₹30 crore aside.
- **Typical Value:** 30% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate sets more margin aside, so the Inbuilt falls.

#### Funding Rate

- **What It Is:** Under the As A Cost rule: the yearly cost of funding the margin.
- **Example:** 3% a year on the margin the book needs.
- **Typical Value:** 3% in Default Values.
- **App Limits:** From 0% To 100%.
- **If You Raise Or Lower It:** A higher rate raises the product cost, so the Inbuilt falls.

#### Outstanding Ratio

- **What It Is:** Under the As A Cost rule: the desk's outstanding margin over its outstanding structured products.
- **Example:** 0.25 means the margin outstanding is a quarter of the products outstanding.
- **Typical Value:** 0.25 in Default Values.
- **App Limits:** From 0 To 10.
- **If You Raise Or Lower It:** A higher ratio raises the cost the rule charges, so the Inbuilt falls.

#### Forward Growth Rule

- **What It Is:** Which growth rate each option's forward uses: this month's Forward Sell Rate for every leg, or a rate for each expiry.
- **Example:** Valuation Month Fwd Sell Rate prices every leg with this month's Forward Sell Rate from Market Data.
- **Typical Value:** Valuation Month Fwd Sell Rate.
- **App Limits:** Valuation Month Fwd Sell Rate; Per Expiry, As Day 1 O26; or Per Expiry Fwd Sell Rate.
- **If You Raise Or Lower It:** Each rule gives other forwards, so every option price and the Inbuilt move.

#### Rate Cap While Selling Forward

- **What It Is:** The highest discount rate a leg may use where the desk sells forward: the last point of the rate curve, or the buying cap plus 0.5%.
- **Example:** Last Curve Point caps those legs at the longest rate on the curve.
- **Typical Value:** Last Curve Point.
- **App Limits:** Last Curve Point or Buying Cap + 0.5%.
- **If You Raise Or Lower It:** A lower cap lowers those legs' discount rate, which moves their prices and the Inbuilt.

> [!IMPORTANT]
> **For The Desk**
>
> The costs feed the product cost and the Inbuilt. The margins, the exchange and stressed rates and the shock settings size the Day 1 Vega Hedge's margin and the Mark To Market table. Margin Rate, Funding Rate and Outstanding Ratio show only under the rule that reads them; As A Cost moves the margin into the product cost. The Rate Cap While Selling Forward is the surface parameters' O2 cap.

## Market Data

Market Data holds what the options are priced with: the volatility surface, a grid of volatilities by expiry and strike, and the surface parameters, such as the bump, the margins, the forward sell rate, the rate caps, the rate curve and the dividends. The surface is shared with the Unwinding and Swap desks.

#### Reference Price

- **What It Is:** The index level the volatility surface was marked at. The surface's columns are % of this price, so it decides which volatility each option reads.
- **Example:** With a Reference Nifty Price of 26,000, the surface's 90% column is Nifty at 23,400.
- **Typical Value:** The surface's own price; the Yahoo close on or before the 1st of its month only when the surface has none.
- **App Limits:** Above 0.
- **If You Raise Or Lower It:** A higher Reference Price puts each strike in a lower column of the surface, so every option reads another volatility. The dividends do not change.
- **Tip:** A price typed here is this desk's own: it shows Edited, resets with one click and is never saved to the shared surface.

> [!IMPORTANT]
> **For The Desk**
>
> Upload Surface and Edit Surface save it for every desk and need the Desk Key. Surface Parameters are this desk's and also need the Desk Key to save; their Reference Nifty and Sensex Prices belong to the surface, so a change to them is saved for every desk, as an edited grid is.
>
> The Reference Nifty and Sensex Prices are the levels the desk marked the surface at, stored with it from its file or from Surface Parameters. They stand for the surface's own month and for any month it is carried into, since its volatilities were marked at its own level. Only for an index the surface carries no price for, the Yahoo close on or before the 1st of the surface's month stands in, shown and priced but never stored. Market Data says which each is: From The Surface, or Yahoo Close On The 1st, No Surface Price. An upload whose file carries no Reference Price keeps the one stored with that month's surface.
>
> | Field | Meaning | Units And Range | Default | How It Moves The Outputs |
> |---|---|---|---|---|
> | Reference Nifty Price, Reference Sensex Price | The 100% anchor of the surface's strike columns | Above 0 | The surface's own price; the Yahoo close on or before the 1st of its month only when it has none | Every leg's volatility and the Reference Strikes, never the dividends: both indices price the dividend list as entered. A price typed on Market Data is this desk's own: it shows Edited, resets with one click to the surface's price or the Yahoo close beneath it, prices every run, is recorded as Edited in the Inputs and Audit exports, and is never saved to the shared surface |
> | Volatility Surface | Volatility by expiry and strike, in % | Above 0, at most 200 | The shared surface | Every leg's volatility: across the strikes, then linear in days between expiries |
> | Surface Parameters | Reference Nifty and Sensex Prices, Bid Or Offer, bump, margins, forward sell rate, caps, rate curve, dividends | As shown; a Reference Price above 0 or blank | This month's saved values | Every leg's rates and margins; the Reference Prices, every leg's volatility |

---

**Part 3 · How The Payoff Becomes Options.** A picture first: the payoff is a line, every bend in it is an option, and the size of the bend is how many.

## From Payoff Rows To Option Positions

Think of the payoff as a line on a chart. Across the bottom is where the index ends, as a % of the Start Level; up the side is the client's return. The rows draw that line piece by piece. Wherever the line bends, the desk needs an option at that level, and the sharper the bend, the more units.

**Every Bend Is An Option**: the default Accelerator's payoff bends at six levels, and each bend is a Put.

| Kink | Buy Or Sell | Units |
|---|---|---|
| 137% | Sell | 10.05 |
| 127% | Buy | 9.05 |
| 125% | Buy | 1 |
| 85% | Sell | 25.6 |
| 84% | Buy | 24 |
| 70% | Buy | 1 |

1. **Draw The Line.** Each row adds a slope over its range, and the rows add up.
2. **Find The Bends.** A kink is a level where the total slope changes.
3. **Count The Units.** The units at a kink are the slope above it less the slope below it: Buy when that is positive, Sell when it is negative.
4. **Put An Option There.** A Put or a Call at the kink's strike bends the payoff by one unit for each unit held.
5. **Close The Top.** Above the highest kink the line must be flat, or a Call or a Futures position must carry it.

| Range | Rows Active | Slope |
|---|---|---|
| 0% To 70% | Slope 160% and Slope −100% | 60% |
| 70% To 84% | Slope 160% | 160% |
| 84% To 85% | Slope 160% and the Step: a Jump of 24% over a Width of 1% is 2,400% | 2,560% |
| 85% To 125% | None | 0% |
| 125% To 127% | Spread at a Participation of 100% | 100% |
| 127% To 137% | Spread From Coupon: 102.5% less 2%, over 10%, is 1,005% | 1,005% |
| Above 137% | None | 0% |

Worked through for the default Accelerator, the slope above less the slope below at each end, where 100% of slope is one unit: 70% Buys 160% − 60% = 1 unit; 84% Buys 2,560% − 160% = 24 units; 85% Sells 25.6; 125% Buys 1; 127% Buys 1,005% − 100% = 9.05 units; 137% Sells 10.05. Above 137% the slope is 0, so no futures are left.

> [!IMPORTANT]
> **For The Desk: The Rules In Full**
>
> 1. Each row adds a slope over its range. A Slope adds its slope. A Spread adds its participation; in the book it is spread over the rupee strikes of its ends, so its pay is exact. A Step adds its Jump over its Width of % points below its At level: a digital.
> 2. The slopes add up on every range between row ends. The Payoff Anchor fixes the height: the return at 100%, or on the plateau above every row.
> 3. A kink is a level where the total slope changes. The units there are the slope above less the slope below: Buy when positive, Sell when negative.
> 4. A Put and a Call both change the slope by +1 per unit across their strike, so either can sit at a kink. A Call where the payoff wants a Put carries its parity futures and pays as the Put; a Put and a Call at one strike split the units so no futures are left.
> 5. The slope above the highest kink needs a Call or a Futures position, or the payoff is unbounded with nothing to hold it. Positions From Payoff adds a Futures at 100% when it is not 0.
> 6. The Cash Part, A − 1, is what the payoff pays at 100% less what the book pays there. The goal seek solves the Inbuilt so the pots pay it.

### The Default Accelerator, Row By Row

2% from 125% to 127%, the rest of the 102.5% Coupon to 137%; 15% protection, a slope of 160% below 85% and 60% below 70%. Cash Part 102.50%, Return Range 102.50% To −90.00%, Level Of A 100% Loss Never, and no futures left over.

| Row | Payoff Terms |
|---|---|
| Row 1 | Spread From 125% To 127%, Participation 100% |
| Row 2 | Spread From 127% To 137%, Participation From Coupon |
| Row 3 | Step At 85%, Width 1%, Jump 24% |
| Row 4 | Slope From 0% To 85%, Slope 160% |
| Row 5 | Slope From 0% To 70%, Slope -100% |

Anchor: Return At Start Level 0%. Coupon: 102.5%.

Kinks: 137% Sell 10.05 · 127% Buy 9.05 · 125% Buy 1 · 85% Sell 25.6 · 84% Buy 24 · 70% Buy 1.

Positions: Put At 137%: Sell 10.05 · Put At 127%: Buy 9.05 · Put At 125%: Buy 1 · Put At 85%: Sell 25.6 · Put At 84%: Buy 24 · Put At 70%: Buy 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -90% | -60% | -48% | -32% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 32.15% | 102.5% | 102.5% | 102.5% | 102.5% |

## Entering Option Positions Directly

With no payoff rows, the positions are the product: add each one, pick Put, Call or Futures and Buy or Sell, turn Override on and type its quantity in units per Start Level of notional. A Call is a real call. The pots return the notional, and the payoff is the book's own.

> [!WARNING]
> **Watch Out**
>
> With payoff rows, leave the quantities automatic: they follow the payoff. A typed quantity is kept as typed, and the Payoff Terms warn how far it moves the book off the payoff.

### Seagull, Typed As Positions

No payoff rows: long futures, buy a 95% Put, sell an 85% Put and a 110% Call, each quantity typed.

No payoff rows: the positions are the product.

Positions: Futures At 100%: Buy 1 · Put At 95%: Buy 1 · Put At 85%: Sell 1 · Call At 110%: Sell 1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |

## How To Replicate Any Option Structure

1. **Draw It.** Draw the payoff at maturity against the final level, as % of the start level.
2. **Cut It Into Pieces.** Break it into straight pieces. A piece between two levels is a Slope; a piece that pays a fixed amount over a range is a Spread; a jump is a Step with a small Width.
3. **Fix Its Height.** Set the Payoff Anchor to the return at 100%, or to the return on the top plateau when that is what the term sheet states.
4. **Leave The Coupon's Rest.** If the term sheet states the Coupon and not one Spread's participation, leave that Participation blank and press Fill From Coupon: the cell then reads From Coupon.
5. **Check It.** Check the Kinks, Return Range, Protection and Level Of A 100% Loss against the term sheet.
6. **Build The Book.** Press Positions From Payoff, or type the positions you want: any Puts, Calls or Futures at the kinks. No Residual Futures warning may show under the rows.
7. **Price It.** Run Simulation.

> [!IMPORTANT]
> **For The Desk**
>
> Static options on one index replicate any payoff of its level at maturity: every European, at maturity structure on a single underlying. Spread over several observation expiries, the book pays the average of the payoffs at those dates: exact for a product that pays an average of returns, and only a strip hedge for a payoff on the average level.

---

**Part 4 · Worked Examples.** Real products, from what the client asks for to what the app builds, with a picture of every payoff.

## Worked Examples: Stories From The Desk

Each story starts with what the client wants, then shows what is typed on the Inputs page, what the app builds from it and how the product pays. Every number is worked out by the app itself, at a start level of 10,000.

### Capital Protected Call, Capped At 30%

- **The Client Wants:** A careful client wants their money safe whatever happens, and a share in the market's rise, up to 30% over the term.
- **So We Enter:** Spread From 100% To 130%, Participation 100%. Payoff Anchor: Return At Start Level 0%.
- **The Hedging Sheet Builds:** 2 kinks, so Positions From Payoff makes: Put At 130%: Sell 1 · Put At 100%: Buy 1.
- **Result:** The client never gets back less than their money, and gains one for one with the index up to a 30% rise. At 80%, 0% · At 100%, 0% · At 115%, 15% · At 130%, 30% · At 150%, 30%.

### Bonus Certificate At Maturity

- **The Client Wants:** A client who expects the market to hold up wants a sure 20% unless the index falls a long way, and all of the rise above 120%.
- **So We Enter:** Slope From 120% To No Limit, Slope 100%; Step At 70%, Width 1%, Jump 50%; Slope From 0% To 70%, Slope 100%. Payoff Anchor: Return At Start Level 20%.
- **The Hedging Sheet Builds:** 3 kinks, so Positions From Payoff makes: Put At 120%: Buy 1 · Put At 70%: Sell 51 · Put At 69%: Buy 50 · Futures At 100%: Buy 1.
- **Result:** At least 20% while the index ends at 70% or higher, the rise one for one above 120%, and the fall one for one below 70%. At 60%, -40% · At 70%, 20% · At 100%, 20% · At 120%, 20% · At 150%, 50%.

### Range Bound: 8% Between 90% And 110%

- **The Client Wants:** A client who expects a calm market wants 8% if the index ends close to where it started, and their money back whatever happens.
- **So We Enter:** Step At 90%, Width 1%, Jump 8%; Step At 110%, Width 1%, Jump -8%. Payoff Anchor: Return At Start Level 8%.
- **The Hedging Sheet Builds:** 4 kinks, so Positions From Payoff makes: Put At 110%: Buy 8 · Put At 109%: Sell 8 · Put At 90%: Sell 8 · Put At 89%: Buy 8.
- **Result:** 8% if the index ends from 90% to just below 110%, and their money back anywhere else. At 80%, 0% · At 90%, 8% · At 100%, 8% · At 110%, 0% · At 130%, 0%.

### Airbag

- **The Client Wants:** A client happy to take some risk wants the rise up to 50%, and a cushion if the market falls: no loss down to 80%, and a softer loss below it.
- **So We Enter:** Spread From 100% To 150%, Participation 100%; Slope From 0% To 80%, Slope 125%. Payoff Anchor: Return At Start Level 0%.
- **The Hedging Sheet Builds:** 3 kinks, so Positions From Payoff makes: Put At 150%: Sell 1 · Put At 100%: Buy 1 · Put At 80%: Sell 1.25.
- **Result:** One for one up to a 50% gain, no loss down to 80%, and below 80% a loss of the final level over 80%, less 1. At 40%, -50% · At 80%, 0% · At 100%, 0% · At 150%, 50% · At 170%, 50%.

### Twin Win At Maturity, 70% Barrier

- **The Client Wants:** A client who expects a big move but cannot say which way wants to gain from a rise or a fall, so long as the index does not end below 70%.
- **So We Enter:** Slope From 70% To 100%, Slope -100%; Slope From 100% To No Limit, Slope 100%; Step At 70%, Width 1%, Jump 60%; Slope From 0% To 70%, Slope 100%. Payoff Anchor: Return At Start Level 0%.
- **The Hedging Sheet Builds:** 3 kinks, so Positions From Payoff makes: Put At 100%: Buy 2 · Put At 70%: Sell 62 · Put At 69%: Buy 60 · Futures At 100%: Buy 1.
- **Result:** The size of the move, up or down, while the index ends at 70% or higher; below 70%, the fall one for one. At 60%, -40% · At 70%, 30% · At 90%, 10% · At 100%, 0% · At 130%, 30%.

## Worked Examples: The Product Catalog

More products the desk may be asked for, at a start level of 10,000. Each is tested against its own formula from 0% to 300%.

### Capital Protected Call, Uncapped

0.8 times the rise, no cap, capital protected.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope From 100% To No Limit, Slope 80% |

Anchor: Return At Start Level 0%.

Kinks: 100% Buy 0.8.

Positions: Put At 100%: Buy 0.8 · Futures At 100%: Buy 0.8.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 4% | 8% | 16% | 20% | 24% | 32% | 40% | 80% | 160% |

### Barrier Reverse Convertible, 70% Barrier At Maturity

A 10% coupon; below 70% at maturity the client also takes the whole fall.

| Row | Payoff Terms |
|---|---|
| Row 1 | Step At 70%, Width 1%, Jump 30% |
| Row 2 | Slope From 0% To 70%, Slope 100% |

Anchor: Return At Start Level 10%.

Kinks: 70% Sell 31 · 69% Buy 30.

Positions: Put At 70%: Sell 31 · Put At 69%: Buy 30.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -90% | -40% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% | 10% |

### Step Up Ladder

5% at 100%, 10% at 110%, 15% at 120%: three digitals.

| Row | Payoff Terms |
|---|---|
| Row 1 | Step At 100%, Width 1%, Jump 5% |
| Row 2 | Step At 110%, Width 1%, Jump 5% |
| Row 3 | Step At 120%, Width 1%, Jump 5% |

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
| Row 1 | Slope From 0% To 90%, Slope -150% |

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
| Row 1 | Slope From 90% To 100%, Slope 100% |
| Row 2 | Slope From 100% To No Limit, Slope 70% |

Anchor: Return At Start Level 0%.

Kinks: 100% Sell 0.3 · 90% Buy 1.

Positions: Put At 100%: Sell 0.3 · Put At 90%: Buy 1 · Futures At 100%: Buy 0.7.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -10% | -10% | -10% | -10% | -10% | -10% | 0% | 3.5% | 7% | 14% | 17.5% | 21% | 28% | 35% | 70% | 140% |

## Worked Examples: The Six Reference Products

The six products the desk priced before the app, each as Payoff Terms rows at its own start level. The kinks and quantities are each reference's own Pricer row 47, and the payoff matches its Product Description at every level, tested from 0% to 300% in 0.5% steps.

| Reference | Products |
|---|---|
| 1 | 3 Yr Protected Call, 23-Jun-2020 |
| 2 | 3 Yr Accelerator, 23-Jun-2020, and the 3 Yr Magnifier |
| 3 | Portfolio Insurance Product 3 Yr, 13-Oct-2021 |
| 4 | 3 Yr Range Bound Magnifier, 13-Jul-2021 |
| 5 | Draft Hedging Sheet, 23-Jul-2019: Uncapped Accelerator |
| 6 | Nifty Ranger Customized, 3-Feb |

### 3 Yr Protected Call, 23-Jun-2020

40% on the plateau above 107%; below it a Slope of 160%, the return falling 1.6% for each 1% the index falls, to a 100% loss at 19.5%.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope From 19.5% To 107%, Slope 160% |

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
| Row 1 | Spread From 100% To 113%, Participation 100% |
| Row 2 | Spread From 113% To 121%, Participation From Coupon |
| Row 3 | Step At 80%, Width 2%, Jump 24% |
| Row 4 | Slope From 0% To 80%, Slope 120% |
| Row 5 | Slope From 0% To 16.6667%, Slope -120% |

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
| Row 1 | Spread From 100% To 100.01%, Participation 100% |
| Row 2 | Spread From 100.01% To 111%, Participation From Coupon |
| Row 3 | Step At 80%, Width 2%, Jump 22% |
| Row 4 | Slope From 0% To 80%, Slope 110% |
| Row 5 | Slope From 0% To 9.0909%, Slope -110% |

Anchor: Return At Start Level 0%. Coupon: 50%.

Kinks: 111% Sell 4.5484 · 100.01% Buy 3.4784 · 100% Buy 1.07 · 80% Sell 12.1 · 78% Buy 11 · 9.0909% Buy 1.1.

Positions: Put At 111%: Sell 4.5484 · Put At 100.01%: Buy 3.4784 · Put At 100%: Buy 1.07 · Put At 80%: Sell 12.1 · Put At 78%: Buy 11 · Put At 9.0909%: Buy 1.1.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -55% | -33% | 0% | 0% | 0% | 0% | 22.71% | 45.45% | 50% | 50% | 50% | 50% | 50% | 50% | 50% |

### Portfolio Insurance Product 3 Yr, 13-Oct-2021

Portfolio insurance: 4.4 times the fall from 100% to 80%, so 88% at 80% and below. Two Puts.

| Row | Payoff Terms |
|---|---|
| Row 1 | Slope From 80% To 100%, Slope -440% |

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
| Row 1 | Spread From 106% To 110%, Participation 100% |
| Row 2 | Spread From 110% To 112%, Participation From Coupon |
| Row 3 | Step At 80%, Width 2%, Jump 25% |
| Row 4 | Slope From 0% To 80%, Slope 125% |
| Row 5 | Slope From 0% To 70%, Slope -100% |
| Row 6 | Spread From 135% To 140%, Participation -600% |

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
| Row 1 | Spread From 100% To 113%, Participation 150% |
| Row 2 | Spread From 113% To 116%, Participation 1350% |
| Row 3 | Step At 85%, Width 2%, Jump 21% |
| Row 4 | Slope From 0% To 85%, Slope 140% |
| Row 5 | Slope From 0% To 28.5714%, Slope -140% |
| Row 6 | Slope From 160% To No Limit, Slope 100% |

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
| Row 1 | Spread From 100% To 108%, Participation 100% |
| Row 2 | Spread From 108% To 110%, Participation 3200% |
| Row 3 | Step At 80%, Width 2%, Jump 28% |
| Row 4 | Slope From 0% To 80%, Slope 140% |
| Row 5 | Slope From 0% To 28.5714%, Slope -140% |
| Row 6 | Slope From 145% To 300%, Slope -100% |

Anchor: Return At Start Level 0%.

Kinks: 300% Buy 1 · 145% Sell 1 · 110% Sell 32 · 108% Buy 31 · 100% Buy 1 · 80% Sell 15.4 · 78% Buy 14 · 28.5714% Buy 1.4.

Positions: Call At 300%: Buy 1 · Call At 145%: Sell 1 · Put At 110%: Sell 32 · Put At 108%: Buy 31 · Put At 100%: Buy 1 · Put At 80%: Sell 15.4 · Put At 78%: Buy 14 · Put At 28.5714%: Buy 1.4.

| Final Level | 0% | 50% | 70% | 80% | 85% | 90% | 100% | 105% | 110% | 120% | 125% | 130% | 140% | 150% | 200% | 300% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Client Return | -100% | -70% | -42% | 0% | 0% | 0% | 0% | 5% | 72% | 72% | 72% | 72% | 72% | 67% | 17% | -83% |

---

**Part 5 · Reference.** Every term in plain words, the questions people ask, the mistakes to avoid, and the desk's rules.

## Glossary

- **Annual Volatility:** The Daily Volatility on a yearly scale: daily times the square root of 365.
- **Bid And Offer:** The two prices of the market: the Bid is what a buyer pays, so the price the desk can sell at; the Offer is what a seller asks, so the price the desk can buy at.
- **Call:** An option that pays when the index ends above its strike: the rise past the strike, per unit.
- **Cash Part:** The part of the payoff paid in cash at maturity rather than by the options; the pots must grow to it.
- **Coupon:** The headline return the client gets on top of their money back when the index does well enough.
- **Crore:** Ten million rupees. ₹100 crore is ₹1,000,000,000.
- **Delta:** How much the book's value moves when the index moves one point. The desk holds futures against it.
- **Desk Key:** The key that lets a desk save to the shared surface and its parameters.
- **Discount Rate:** The rate that brings a payment at maturity back to its value today.
- **Dividends:** What the index's companies pay their shareholders; they lower the index's forward.
- **Expiry:** A date the index is read on. Each option is split equally across the expiries.
- **Forward:** Where the index is expected to be at an expiry once interest and dividends are counted: the level an option is priced around.
- **Forward Sell Rate:** The month's rate on Market Data that grows each option's forward; plus the Premium Rate Spread it gives the Premium Growth Rate.
- **Futures:** A contract that moves one for one with the index, with no premium.
- **Gamma:** How fast the delta itself changes as the index moves.
- **Goal Seek:** The search that finds the Inbuilt: it tries values until the pots grow to exactly the Cash Part.
- **Hedge Strike:** The strike of the option the desk trades on day one to balance the book's vega.
- **Inbuilt:** The desk's share of the client's money, as a % of the notional, set aside on day one. The app solves it so that what is left grows to exactly what the payoff needs.
- **Internal Rate Of Return:** The client's return as a yearly rate.
- **Kink:** A level where the payoff bends. Each kink needs an option, and the size of the bend is how many units.
- **Margin:** Cash the exchange holds while options and futures are open. It grows at the Margin Growth Rate.
- **Mark To Market:** What the book is worth at today's prices, and here the margin it needs as the index moves.
- **Maturity:** The day the product ends and the client is paid: the Valuation Date plus the Tenor.
- **NBFC:** A non-banking finance company: the lender that holds most of the client's money as a deposit until maturity.
- **Notional:** How much client money the product raises, typed in crore.
- **Option:** A contract that pays only if the index ends past its strike: a Put below it, a Call above it.
- **Option Book:** All the positions together. At maturity it pays the part of the return that depends on the index.
- **Participation:** How much a Spread pays per point of the index's move inside its range: 1 is one for one.
- **Payoff:** What the client gets at maturity for each final level of the index.
- **Payoff Anchor:** What fixes the payoff's height: its return at the Start Level, or on the flat top above every row.
- **Premium:** The price of an option. Selling options brings premium in, and it grows until maturity.
- **Premium Growth Rate:** The rate the premium grows at; the rate curve's linked points follow it.
- **Protection:** How far the index can fall before the client's return drops below its value at the Start Level.
- **Put:** An option that pays when the index ends below its strike: the fall past the strike, per unit.
- **Rate Curve:** Interest rates for each length of time, read for each option's expiry.
- **Reference Price:** The index level the volatility surface was marked at; its columns are % of this price.
- **Residual Futures:** Any rise or fall the positions leave above the top kink. It must be 0; a warning under the rows shows it when it is not.
- **Rho:** How much the book's value moves when interest rates rise 1%.
- **Slope:** A payoff row that adds a steady rise or fall across a range; also, how steep the payoff is.
- **Spot:** Today's level of the index: its last close.
- **Spread:** A payoff row that pays a set amount across a range of levels.
- **Start Level:** The index level that counts as 100%: the spot plus the uplift, rounded.
- **Step:** A payoff row that jumps by its Jump at one level: a digital.
- **Stress Test:** A sudden fall of the index, sized by the Shock Sigmas and Shock Days, used to set the hedge's margin.
- **Strike:** The level where an option starts to pay, as a % of the Start Level or in points.
- **Tenor:** How long the product lives, in days.
- **Theta:** How much the book's value changes as one day passes.
- **Underlying:** The index the product follows: Nifty or Sensex.
- **Vega:** How much the book's value moves when volatility rises one point.
- **Vega Hedge:** The option the desk trades on day one so the book's vega is balanced.
- **Volatility:** How much the index swings. More volatility makes options dearer.
- **Volatility Surface:** A grid of volatilities by expiry and strike; each option reads its own from it.
- **Width:** How many % points below its At level a Step's jump is spread across: 1% for one point.

## Questions People Ask

**Why Did A Number I Typed Change By Itself?**

A value that breaks a rule is corrected to the nearest valid one when you leave the field, and a note under it says what happened, such as Lowered To The Maximum. Corrections: What A Bad Entry Becomes lists every case.

**Why Is A Step Of The Inputs Page Locked?**

Each step opens once the steps before it are filled. The lock names the step to finish first.

**Why Does Run Simulation Show A List Instead Of Results?**

Something is still missing, or breaks a rule across fields, such as a kink with no position. The list names each field and its fix; Checks That Stop A Run lists them all.

**Why Does The Inbuilt Fall When I Raise The Coupon?**

A higher Coupon promises the client more, so the option book costs more and the pots must grow to more. Less is left for the desk.

**What Moves The Inbuilt Most?**

In the default Accelerator, the Tenor and the NBFC Rate, because the deposit is the biggest pot; then the Coupon and the payoff, the costs one for one, and the margin.

**Put Or Call At A Kink?**

Either: a Put and a Call bend the payoff by the same amount at their strike. A Call where the payoff wants a Put carries its own futures, so the totals do not change. The desk uses Puts by default.

**What Is Residual Futures, And Why Must It Be 0?**

It is any rise or fall the positions leave above the top kink. Nothing in the book would hold it, so Run Simulation stops until a Call or a Futures position does: press Positions From Payoff, or add a Call at the top kink.

**Why Do My Expiry Dates Move When I Type Them?**

Options expire on the last Tuesday of the month for Nifty and the last Thursday for Sensex, so each date moves there, and into its place after the one before.

**Does The Order Of The Payoff Rows Matter?**

No. The rows add up; the arrow only moves a row so they read in order.

**Where Do The Spot And The Volatility Come From?**

The spot is the last close from Yahoo. The Daily Volatility is NSE's FOVOLT file for the Valuation Date; when that file cannot be read, the same rule is run on the Yahoo closes. Each option's own volatility comes from the surface on Market Data.

**Is My Work Saved?**

No: nothing is kept between visits, and a reload goes back to Default Values. Download the Excel file to keep the inputs and the results.

**Who Can Change The Volatility Surface?**

Anyone can read it. Uploading or editing it, or saving the Surface Parameters, needs the Desk Key, because the surface is shared with the Unwinding and Swap desks.

## Common Mistakes

- Typing a Step's Jump as the level it falls to: the Jump is the move, such as 24% for a drop from 0% to −24%.
- Typing the Width in rupee points: the Width is in % points of the start level, 1% for one point.
- Typing a Participation or a Slope as a multiple: they are %, so one for one is 100%, not 1.
- Two Spreads From Coupon: only one Spread can take the Coupon's rest.
- A Coupon the rows cannot pay: it is raised or lowered to what the payoff pays, with a note.
- A payoff that keeps rising with no Call or Futures above it: add a Call at the top kink or press Positions From Payoff.
- Two automatic Puts, or two automatic Calls, at one strike: merge them.
- A Slope's To left at 85% when the slope should run without limit: clear To for No Limit.
- Expecting the order of the rows to matter: it does not; the rows add up.
- Typing the Notional in rupees: it is in crore, so ₹100 crore is 100.

## What Can And Cannot Be Replicated

Can: any payoff of the index's level at maturity, or the average of such payoffs over the observation expiries, on one underlying, Nifty or Sensex: calls, puts, spreads, ranges, digitals, ladders, barriers observed only at maturity, twin wins, bonus certificates, reverse convertibles, airbags, leveraged or partial protection, capped or uncapped, with any number of kinks and jumps of either sign.

| Cannot Be Replicated | Why | Nearest Replicable Approximation |
|---|---|---|
| Autocall, early redemption | Pays at an earlier date, depending on the path | None exact; price each call date as a digital at that expiry in its own product |
| Knock-in or knock-out barrier watched every day | Depends on every close, not the final one | The same barrier observed only at maturity, as a Step |
| Lookback | Pays on the highest or lowest level reached | None exact; averaging over many expiries softens the path |
| Cliquet, ratchet | Locks in gains period by period | None exact |
| Worst-of, best-of, baskets | Needs more than one underlying | None here: one index only |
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
| A row's To at or below its From | One point above the From | Raised Above Lower, 128.000% |
| A Step's Width past its At level | One point below the At level | Lowered Below The Level, 84.00% |
| A row under one rupee point wide | One point wide | Widened To One Point, 100.0094% |
| A Coupon the rows cannot pay | What the payoff pays, or just above what the other rows pay | Set To What The Payoff Pays, 82.000% |
| A Buy Or Sell against the payoff | The side the payoff needs | Set To Sell, The Payoff Needs It |

> [!WARNING]
> **Watch Out**
>
> Not corrected: text that is no number or no date goes back to its last value with a popup; an empty required field, a kink with no position, two automatic positions of one type at one strike, an unbounded payoff with no Call or Futures, and two Spreads From Coupon are listed by Run Simulation with their fix.

## Checks That Stop A Run

| Code | Rule | Fix |
|---|---|---|
| positions-empty-payoff-empty | Neither rows nor positions | Add a row and press Positions From Payoff, or add a position with its quantity typed |
| payoff-leg-missing | A kink with no position | Add the position it names, or press Positions From Payoff |
| leg-duplicate | Two automatic positions of one type at one strike | Merge them |
| payoff-unbounded | A top slope with no Call or Futures above it | Add a Call at the top kink or a Futures position |
| row-participation-derived | Two Spreads From Coupon, or one with no Coupon | Type one participation, or the Coupon |
| leg-count, row-count | More than 100 positions or rows | Remove some |
| leg-zero, a warning | A position at no kink, priced at 0 | Remove it, or type its quantity |
| payoff-book-gap, a warning | Typed quantities move the book off the payoff | Turn the Override off, or match the rows |
| loss-cap, a warning | The payoff passes −100% before a 90% fall | Floor the payoff with a Slope, or accept it |

## Desk Rules And The Reference Products

| Rule | Default | In The Reference Products |
|---|---|---|
| Forward Growth Rule | Valuation month Fwd Sell rate | Per expiry as Day 1 O26 in references 1, 2, 5 and 6; each expiry's rate as it is in 3 and 4 |
| Rate Cap While Selling Forward | Last curve point | Buying cap + 0.5% in all six |
| Margin Rule | The Mark To Market tab's 0% row | Delta × Spot × Rate in 1 and 2; Fixed % Of Notional in 3 and 4; As A Cost in 5 and 6 |
| Start Level | Round up to 100 | Round down to 100, then add 100 points |
| Rupee Strikes | Whole points | Unrounded in reference 5 |

Three agreed decisions, each a named test. The Nifty Ranger is priced exactly as its rows say: the Slope of −1 from 145% takes the 72% Coupon to 0 near 217% and the client loses principal above it, to −83% from 300%. The Range Bound Magnifier below −80% follows its option book, −55% at −100%; its Product Description formula rises again there, an artefact of the original. The Portfolio Insurance Product grows its premium at the Premium Growth Rate; the NBFC rate its original used there is a typo.
