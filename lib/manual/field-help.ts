import { DEFAULT_TERMS } from "@/lib/engine/defaults";
import { MAX_LEVEL, MAX_PAYOFF_ROWS, MAX_POSITIONS } from "@/lib/engine/payoff";
import { MAX_EXPIRIES, MIN_EXPIRIES } from "@/lib/engine/schedule";
import { DEFAULT_RULES } from "@/lib/inputs/draft";
import { helpRange, INPUT_SECTIONS } from "@/lib/validation/inputRules";

/**
 * The plain-language help behind every "i" on the Inputs page and beside the Reference Prices on Market Data, written for
 * someone new to structured products. It is one source: the popovers show it as it is, and lib/manual/content.ts prints the same
 * entries into docs/MANUAL.md, the Guide page and the Guide PDF, field by field, so the three never drift apart. Limits come from
 * the rules the fields are checked with and defaults from the desk's own terms. tests/unit/manual.test.ts holds it to the desk's
 * copy rules: no brackets, words spelled out.
 *
 * Kept apart from the rest of the manual so the Inputs page ships the help and not the whole Guide.
 */

export type FieldHelp = {
  /** The field's name as the page shows it. */
  title: string;
  /** What It Is: one or two plain sentences. */
  what: string;
  /** Example: a real number in context. */
  example: string;
  /** Typical Value: what the desk usually has here. */
  typical: string;
  /** App Limits: what the field accepts. */
  limits: string;
  /** If You Raise Or Lower It: what moves, the Inbuilt above all. */
  effect: string;
  /** Tip: a shortcut or a common mistake. */
  tip?: string;
};

export type GroupHelp = {
  title: string;
  /** What This Step Does, in two lines. */
  summary: [string, string];
};

/** The labels a help entry shows its parts under, in order: the popover, the Guide page, the PDF and docs/MANUAL.md all use them. */
export const HELP_LABELS = {
  what: "What It Is",
  example: "Example",
  typical: "Typical Value",
  limits: "App Limits",
  effect: "If You Raise Or Lower It",
  tip: "Tip",
} as const satisfies Record<Exclude<keyof FieldHelp, "title">, string>;

export const GROUP_LABEL = "What This Step Does";

const pct = (x: number) => `${+(x * 100).toFixed(3)}%`;
const num = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 3 });

export const FIELD_HELP = {
  // ------------------------------------------------------------------ 1 Underlying And Market
  underlying: {
    title: "Underlying",
    what: "The stock market index the product follows: Nifty or Sensex. What the client gets back depends on where this index ends up.",
    example: "Pick Sensex, and a product that pays one for one on the rise pays 10% when the Sensex ends 10% above where it started.",
    typical: "Sensex in Default Values; otherwise the index the term sheet names.",
    limits: "Nifty or Sensex.",
    effect: "Switching it changes the spot, the expiry day, the hedge strike rule and the volatility the options read, so every price moves. Nifty expiries fall on the last Tuesday of the month, Sensex expiries on the last Thursday.",
    tip: "Pick it first: the spot, the expiries and the hedge strike all follow it.",
  },
  valuationDate: {
    title: "Valuation Date",
    what: "The day the product is priced on, usually today. Every count of days starts here: how long the money grows and how long each option has to run.",
    example: "A Valuation Date of 01-Dec-2026 and a Tenor of 1,940 days put the maturity on 24-Mar-2032.",
    typical: "Today in India, or the last close in Default Values.",
    limits: "A real date, today or earlier; a later date moves back to today.",
    effect: "A later date shortens the life of every option and moves the month the forward rates are read from, so the default expiries move with it.",
    tip: "Type 31-Oct-2026, 2026-10-31 or 31-10-2026, or pick the day from the calendar beside the field.",
  },
  spot: {
    title: "Spot",
    what: "Today's level of the index, its last close. The product's 100% level, the Start Level, is built from it.",
    example: "A Sensex spot of 82,000 with a 0.6% uplift gives a Start Level of 82,500: 82,492 rounded up to the next 100.",
    typical: "The live close, fetched for you from Yahoo.",
    limits: `${helpRange("spot")}.`,
    effect: "A higher spot raises the Start Level and every strike in points, and moves the volatility each option reads, so the Inbuilt moves with it.",
    tip: "Blank Inputs starts it empty: press Fetch to load the close. In Default Values the round arrow fetches it again.",
  },
  hedgeStrike: {
    title: "Hedge Strike",
    what: "The strike of the extra option the desk trades on day one to balance the book against swings in volatility, the vega hedge.",
    example: "Sensex spot 82,000 times 1.006 is 82,492, rounded up to a hedge strike of 82,500. Nifty spot 26,120 plus 150 is 26,270, rounded up to 26,300.",
    typical: "Auto: Nifty spot plus 150, Sensex spot times 1.006, each rounded up to the next 100.",
    limits: `${helpRange("hedgeStrike")}.`,
    effect: "It moves the Day 1 Vega Hedge and the margin that hedge needs, so the Inbuilt moves only a little. The client's payoff does not change.",
    tip: "Typing a strike turns Auto off; tick Auto to follow the spot again.",
  },
  startLevel: {
    title: "Start Level",
    what: "The index level that counts as 100%. Every strike and every return of the product is measured against it.",
    example: "With a Start Level of 82,500, a strike of 85% sits at 70,125 points, and a final level of 90,750 is a rise of 10%.",
    typical: "The spot plus the Start Level Uplift, rounded up to the next 100.",
    limits: "Calculated: set it through the Spot and the Start Level fields of Product Terms.",
    effect: "A higher Start Level means the index has to rise further before the client earns the same return.",
  },
  fetchedAt: {
    title: "Fetched At",
    what: "When the spot was last fetched, in India time.",
    example: "A time from this afternoon says the spot is today's close; yesterday's time says it is a day old.",
    typical: "The moment of the last fetch.",
    limits: "Read only.",
    effect: "Nothing: it only shows how fresh the spot is.",
    tip: "If it looks old, fetch the spot again before you price.",
  },

  // ------------------------------------------------------------------ 2 Product Terms
  productName: {
    title: "Product Name",
    what: "A name for the product, for your own reference. It titles the Product Description and the downloads.",
    example: "5 Yr Sensex Accelerator, Dec 2026.",
    typical: "Structured Product in Default Values.",
    limits: "Any text, at most 120 characters.",
    effect: "No number changes.",
  },
  notionalCr: {
    title: "Notional In Crore",
    what: "How much client money the product raises, in crore of rupees. Every rupee amount and every contract count scales with it.",
    example: "100 means ₹100 crore. With a Cash Part of 102.5% the pots must grow to ₹202.50 crore by maturity.",
    typical: `${num(DEFAULT_TERMS.notionalCr)} in Default Values.`,
    limits: `${helpRange("notionalCr")}.`,
    effect: "Doubling it doubles every rupee amount and contract count, while the Inbuilt as a % stays the same.",
    tip: "Type crore, not rupees: 100, not 1,000,000,000.",
  },
  tenorDays: {
    title: "Tenor In Days",
    what: "How long the product lives, in calendar days from the Valuation Date to maturity.",
    example: "1,940 days is about 5 years and 4 months.",
    typical: `${num(DEFAULT_TERMS.tenorDays)} in Default Values.`,
    limits: `${helpRange("tenorDays")}.`,
    effect: "A longer tenor gives the deposit and the premium more time to grow, so the Inbuilt rises; a shorter one lowers it.",
    tip: "The last expiry must fall on or before maturity: a tenor short of it is raised to reach it, with a note.",
  },
  coupon: {
    title: "Coupon",
    what: "The headline return the client gets on top of their money back when the index does well enough. It is optional: a Spread set From Coupon, with Fill From Coupon under the rows, takes whatever the other rows leave of it.",
    example: "Coupon 102.5% means the client gets back their money plus 102.5% if the target is met: in Default Values, if the index ends at 137% of the Start Level or higher.",
    typical: `${pct(DEFAULT_TERMS.coupon)} in Default Values; blank when every Spread has its own participation.`,
    limits: `${helpRange("coupon")}, or blank.`,
    effect: "A higher coupon pays the client more, so the book needs more options and the Inbuilt falls; a lower one raises the Inbuilt.",
    tip: "A coupon the rows cannot pay is moved to what the payoff pays, with a note under the field.",
  },
  startLevelUplift: {
    title: "Start Level Uplift",
    what: "A small markup on the spot before it becomes the 100% level, so the product starts a little above today's index.",
    example: "A spot of 82,000 with a 0.6% uplift is 82,492, which rounds up to a Start Level of 82,500.",
    typical: `${pct(DEFAULT_TERMS.startLevelUplift)} in Default Values.`,
    limits: `${helpRange("startLevelUplift")}.`,
    effect: "A higher uplift raises the Start Level and every strike in points, so the index has to rise further to pay the client the same.",
  },
  startLevelRounding: {
    title: "Start Level Rounding In Points",
    what: "The step the Start Level is rounded to, in index points.",
    example: "With 100, a spot plus uplift of 82,492 becomes 82,500; with 1 it stays 82,492.",
    typical: `${num(DEFAULT_TERMS.startLevelRounding)} in Default Values.`,
    limits: `${helpRange("startLevelRounding")}.`,
    effect: "A bigger step can move the Start Level further from the spot plus uplift.",
  },
  startLevelDirection: {
    title: "Start Level Rounds",
    what: "Whether the Start Level rounds up or down to its step.",
    example: "82,492 rounds Up to 82,500, or Down to 82,400.",
    typical: "Up; some older desk products round Down.",
    limits: "Up or Down.",
    effect: "Down gives a lower Start Level, so the client needs a smaller rise for the same return.",
  },
  startLevelOffset: {
    title: "Start Level Offset In Points",
    what: "Points added to the Start Level, before or after the rounding.",
    example: "An offset of 100 after rounding Down: 82,450 rounds down to 82,400, plus 100 is 82,500.",
    typical: `${num(DEFAULT_RULES.startLevelOffset)} in Default Values.`,
    limits: `${helpRange("startLevelOffset")}.`,
    effect: "A positive offset raises the Start Level by that many points, and every strike in points with it.",
  },
  startLevelOffsetBefore: {
    title: "Start Level Offset Applies",
    what: "Whether the offset is added after the Start Level is rounded, or to the spot before it is.",
    example: "Nifty spot 26,120 with no uplift. After Rounding, Down to 100 with 100 points: 26,100 plus 100 is 26,200. Before Rounding, Up to 100 with 150 points: 26,270 rounds up to 26,300.",
    typical: "After Rounding.",
    limits: "After Rounding or Before Rounding.",
    effect: "Before adds the points first, so the rounding can carry the Start Level up to the next step.",
  },
  roundRupeeStrikes: {
    title: "Rupee Strikes",
    what: "Whether each strike in points is rounded to a whole point, or kept exactly as the Start Level times the strike %.",
    example: "A Start Level of 82,500 and a strike of 84.5% is 69,712.5 points: rounded to 69,713, or kept Unrounded.",
    typical: "Whole Points; one older desk product keeps them Unrounded.",
    limits: "Whole Points or Unrounded.",
    effect: "A very small change: the units of a Spread or a Step are spread over the rounded width.",
  },

  // ------------------------------------------------------------------ 3 Observation Expiries
  expiryCount: {
    title: "Number Of Expiry Dates",
    what: "How many dates the index is read on. The client's return is the average of the payoff on these dates.",
    example: "6 dates, one each quarter: each date carries one sixth of every option.",
    typical: `${DEFAULT_TERMS.expiryMonths.length} in Default Values.`,
    limits: `From ${MIN_EXPIRIES} To ${MAX_EXPIRIES}, Whole Numbers Only.`,
    effect: "More dates average the return over a longer window, which softens a last minute rise or fall and changes every option's price.",
    tip: "Use the plus and minus buttons, or type the number.",
  },
  hedgeExpiryIndex: {
    title: "Hedge Option Expiry",
    what: "Which of the expiries the day one vega hedge option uses.",
    example: "With 6 expiries the median is Expiry 3; with 5 it is Expiry 3 too.",
    typical: "The median expiry: the middle one, or the earlier of the two middle ones for an even count.",
    limits: "One of the expiries.",
    effect: "It moves only the Day 1 Vega Hedge: a later expiry means a longer dated hedge option, which carries more vega, so fewer of them are needed.",
  },
  expiryDate: {
    title: "Expiry",
    what: "One date the index is read on. Each date moves to the last expiry day of its month: the last Tuesday for Nifty, the last Thursday for Sensex.",
    example: "Type 01-Apr-2030 for a Sensex product and it moves to Thursday 25-Apr-2030, with a note under the date.",
    typical: `In Default Values, the expiries of the months ${DEFAULT_TERMS.expiryMonths.join(", ")} after the Valuation Date.`,
    limits: "After the Valuation Date, each after the one before, on or before maturity.",
    effect: "A later date gives the options more time to run, which usually makes them dearer; a date past maturity raises the tenor to reach it.",
    tip: "Fill Expiry 1, then press Monthly From First Expiry or Quarterly From First Expiry for the rest, or paste a list with Bulk Edit.",
  },

  // ------------------------------------------------------------------ 4 Option Positions
  position: {
    title: "Position",
    what: "One line of the option book: an option or a futures contract the desk buys or sells to deliver the payoff.",
    example: "Position 1: a Put at 137%, Sell 10.05 units.",
    typical: "Six Puts in Default Values, at 137%, 127%, 125%, 85%, 84% and 70%.",
    limits: `1 To ${MAX_POSITIONS} positions, in any order.`,
    effect: "Each position adds a leg on the Pricer and moves the premium, the Greeks and the hedge.",
    tip: "Press Positions From Payoff to build the whole book from the payoff rows in one go.",
  },
  strike: {
    title: "Strike %",
    what: "The level where the option starts to pay, as a % of the Start Level.",
    example: "A Put at 85% on a Start Level of 82,500 pays when the index ends below 70,125.",
    typical: "Where the payoff bends: each kink the Payoff Terms list.",
    limits: `Above 0% To ${MAX_LEVEL}% of the Start Level.`,
    effect: "Moving a strike moves where the payoff bends. With Auto quantities, a strike away from every kink gets no quantity.",
    tip: "Type the % here or the points in Level In Points: either one sets the other.",
  },
  level: {
    title: "Level In Points",
    what: "The same strike in index points: the Start Level times the Strike %.",
    example: "85% of a Start Level of 82,500 is 70,125 points.",
    typical: "Shown for every strike once the spot is in.",
    limits: "Typing points sets the Strike % to 4 decimals.",
    effect: "The same as moving the Strike %: they are one number in two units.",
  },
  type: {
    title: "Put, Call Or Futures",
    what: "The kind of contract. A Put pays when the index ends below its strike, a Call when it ends above it, and a Futures moves one for one with the index.",
    example: "One unit of a Put at 85% pays 5% of the Start Level if the index ends at 80%.",
    typical: "Put in Default Values. A Put and a Call both bend the payoff by the same amount at their strike, so either can sit at a kink.",
    limits: "Put, Call or Futures.",
    effect: "A Call where the payoff wants a Put carries its own futures, so the product pays the same: the Pricer shows other prices, the totals do not change.",
  },
  side: {
    title: "Buy Or Sell",
    what: "Whether the desk buys the position or sells it. With Auto quantities the side follows the payoff.",
    example: "Above 137% the default payoff stops rising, so the desk sells there: Sell 10.05.",
    typical: "Follows the payoff: Buy where the payoff turns steeper as the index rises, Sell where it turns flatter.",
    limits: "Buy or Sell.",
    effect: "A side against the payoff is set back to the side the payoff needs, with a note.",
    tip: "To hold a side of your own, turn Override on and type the quantity.",
  },
  quantity: {
    title: "Quantity",
    what: "How many units of the option the desk holds for each Start Level of notional. On Auto it is how much the payoff's slope changes at the strike.",
    example: "At 127% the default payoff goes from a slope of 1 below to 10.05 above, so the desk buys 9.05 units there.",
    typical: "Auto, following the payoff.",
    limits: `${helpRange("quantity")} units when typed.`,
    effect: "More units make the payoff steeper at that strike and cost more premium. A typed quantity that does not match the payoff is warned under Payoff Terms.",
  },
  override: {
    title: "Override",
    what: "Auto lets the quantity follow the payoff; Typed lets you type your own.",
    example: "With no payoff rows, turn it on for every position and type each quantity: the positions are then the product.",
    typical: "Auto.",
    limits: "Auto or Typed.",
    effect: "A typed quantity stays as typed even when the payoff changes.",
  },
  bidOffer: {
    title: "Bid Or Offer",
    what: "Which side of the market this one leg is priced on. Bid is the price the desk could sell at, Offer the price it could buy at.",
    example: "Surface uses the Bid Or Offer set with the surface on Market Data; Offer prices this leg at the Offer instead.",
    typical: "Surface.",
    limits: "Surface, Bid or Offer.",
    effect: "It moves this leg's price through its rate cap and its dividend factor; on Offer the leg also takes the surface's volatility add-on.",
  },

  // ------------------------------------------------------------------ 5 Payoff Terms
  row: {
    title: "Row",
    what: "One piece of the payoff. The rows add up, so their order does not matter.",
    example: "Row 1 pays 2% between 125% and 127%, Row 2 the rest of the Coupon between 127% and 137%: together they climb to 102.5%.",
    typical: "Five rows in Default Values.",
    limits: `Up to ${MAX_PAYOFF_ROWS} rows, in any order, and they may overlap.`,
    effect: "Each row bends the payoff at its ends, and each bend becomes a position.",
    tip: "The arrow moves a row up only to read the rows in order; the cross removes it.",
  },
  kind: {
    title: "Spread, Slope Or Step",
    what: "A Spread pays a set amount across a range of levels. A Slope adds a steady rise or fall across a range. A Step is a sudden jump at one level.",
    example: "Spread From 125% To 127% at a Participation of 100%: the client gains 2% as the index goes from 125% to 127% of the Start Level.",
    typical: "A new row in Default Values: a Spread from 100% to 110% at 100%, a Slope from 0% to 85% at 100%, or a Step at 85%, 1% wide, with a Jump of 24%.",
    limits: "Spread, Slope or Step.",
    effect: "Changing the kind keeps what the row pays where it can, and moves its bends.",
  },
  range: {
    title: "Range",
    what: "Where the row acts, as % of the Start Level. A Spread or a Slope runs From one level To another; a Slope left without a To runs with No Limit. A Step jumps At one level, spread over a Width of % points just below it.",
    example: "A Step At 85% with a Width of 1% moves the return between 84% and 85%.",
    typical: "In Default Values, From 125% To 127% for the first Spread, and At 85% with a Width of 1% for the Step.",
    limits: `Above 0% To ${MAX_LEVEL}% of the Start Level; a Slope may start at 0%; To above From; a Width above 0% that ends above 0%.`,
    effect: "Moving a level moves a bend of the payoff, and the position at that bend. A narrower Width makes a Step sharper and needs more units at its two ends.",
    tip: "A common mistake: the Width is in % points of the Start Level, 1% for one point, not in index points.",
  },
  amount: {
    title: "Amount",
    what: "How much the row pays, as % of the index's move. Participation is the client's share of the rise inside a Spread; From Coupon in its place means the Spread takes whatever the Coupon leaves after the other rows, worked out so the rows pay the Coupon at the Spread's top; Fill From Coupon under the rows sets it. Slope is the gain or loss for each % the index moves. Jump is how far a Step moves the return.",
    example: "A Participation of 100% across 125% to 127% pays 2%. A Slope of 160% below 85% loses 1.6% for every 1% the index falls. A Jump of 24% at 85% is a 24% drop just below 85%.",
    typical: "In Default Values, a Participation of 100%, a Slope of 100% and a Jump of 24%.",
    limits: `${helpRange("rate")} for a Participation or a Slope; ${helpRange("size")} for a Jump.`,
    effect: "A bigger amount pays the client more, so the book buys more options and the Inbuilt falls.",
    tip: "Typing a participation over From Coupon makes it the row's own. A common mistake: the Jump is the size of the move, not the level it falls to; 24% is a fall from 0% to −24%.",
  },
  pays: {
    title: "Pays",
    what: "What the row adds to the client's return across its range, read out from the Start Level: a row above 100% as the index rises through it, a row below 100% as it falls through it.",
    example: "Spread 127% To 137% From Coupon pays 100.5%: the 102.5% Coupon less the 2% the Spread below it pays. The Step at 85% pays −24%: the client loses 24% as the index falls past 85%.",
    typical: "A Spread pays its participation times its width, a Slope its slope times its width, a Step its jump.",
    limits: "Read only; a Slope with No Limit shows No Limit.",
    effect: "It follows the row's own numbers.",
    tip: "The line under the rows adds them up at their top and checks them against the Coupon.",
  },
  payoffAnchor: {
    title: "Payoff Anchor",
    what: "What fixes the height of the payoff: the client's return when the index ends at the Start Level, or the return on the flat top above every row.",
    example: "Return At Start Level 0%: if the index ends exactly where it started, the client gets their money back, no more and no less.",
    typical: "Return At Start Level.",
    limits: "Return At Start Level or Return On The Top Plateau.",
    effect: "Pick the one the term sheet states; the number beside it then lifts or lowers the whole payoff.",
  },
  anchorValue: {
    title: "Return At The Anchor",
    what: "The client's return at the anchor, in %. It lifts or lowers the whole payoff by the same amount everywhere.",
    example: "Return At Start Level 2%: the client gets 2% even if the index ends flat, and 2% more at every other level.",
    typical: "0% in Default Values.",
    limits: `${helpRange("anchor")}.`,
    effect: "A higher return pays the client more everywhere, so the Inbuilt falls.",
  },
  cashPart: {
    title: "Cash Part",
    what: "The part of the payoff paid in cash at maturity rather than by the options: what the deposit, the premium and the margin together must grow to.",
    example: "A Cash Part of 102.5% on ₹100 crore means the pots must grow to ₹202.50 crore by maturity.",
    typical: "The Coupon, for the default Accelerator.",
    limits: "Read only.",
    effect: "A higher Cash Part leaves less for the desk, so the Inbuilt falls.",
  },
  returnRange: {
    title: "Return Range",
    what: "The best and the worst return the payoff can give, for a final level from 0% to 500% of the Start Level.",
    example: "102.50% · −90.00%: at best the client gets 102.5%, at worst they lose 90%.",
    typical: "102.50% · −90.00% in Default Values.",
    limits: "Read only; No Limit when the payoff keeps rising.",
    effect: "Check it against the best and the worst case the term sheet promises.",
  },
  protection: {
    title: "Protection",
    what: "How far the index can fall below the Start Level before the client's return drops below what it is at the Start Level.",
    example: "Protection of 15%: the client gets at least their money back while the index ends above 85%.",
    typical: "15% in Default Values.",
    limits: "Read only.",
    effect: "Move the Step's Level or the top of the falling Slope to change it.",
  },
  lossLevel: {
    title: "Level Of A 100% Loss",
    what: "The index level at which the client would lose all of their money.",
    example: "Never: in Default Values the client keeps at least 10% of their money even if the index falls to 0.",
    typical: "Never in Default Values.",
    limits: "Read only.",
    effect: "A level above 10% of the Start Level is warned: the client could lose everything before a 90% fall.",
  },

  // ------------------------------------------------------------------ 6 Rates
  nbfcRate: {
    title: "NBFC Rate",
    what: "The rate the client's money earns while it sits with the NBFC, a non-bank lender, until maturity. Most of the money goes here.",
    example: "₹90 crore at 8% for 1,940 days grows to about ₹135.5 crore.",
    typical: `${pct(DEFAULT_TERMS.nbfcRate)} in Default Values.`,
    limits: `${helpRange("nbfcRate")}.`,
    effect: "A higher rate grows the deposit faster, so the Inbuilt rises; a lower one lowers it. On a five year product it moves the Inbuilt more than any other rate.",
  },
  premiumRate: {
    title: "Premium Growth Rate",
    what: "The rate the option premium grows at until maturity. The rate curve's linked points follow it, so it also moves the rates the options are priced with.",
    example: "A Forward Sell Rate of 6.6% plus a Premium Rate Spread of 1% gives 7.6%.",
    typical: "Auto: this month's Forward Sell Rate plus the Premium Rate Spread, both from Market Data.",
    limits: `${helpRange("premiumRate")}.`,
    effect: "A higher rate grows the premium faster and moves the linked rate curve; in the default Accelerator the Inbuilt rises.",
    tip: "Typing a rate turns Auto off; tick Auto to link it again.",
  },
  marginGrowthRate: {
    title: "Margin Growth Rate",
    what: "The rate the cash set aside as exchange margin earns until maturity.",
    example: "₹32 crore of margin at 6.579% grows for the whole tenor beside the deposit.",
    typical: `${pct(DEFAULT_TERMS.marginGrowthRate)} in Default Values.`,
    limits: `${helpRange("marginGrowthRate")}.`,
    effect: "A higher rate grows the margin pot faster, so the Inbuilt rises.",
  },

  // ------------------------------------------------------------------ 7 Volatility
  dailyVol: {
    title: "Daily Volatility",
    what: "How much the index typically moves in a day, from NSE's daily volatility file, FOVOLT.",
    example: "0.88% a day is about 16.8% a year: 0.88% times the square root of 365.",
    typical: "Fetched from NSE for the Valuation Date; usually between 0.5% and 1.5%.",
    limits: `${helpRange("dailyVol")}.`,
    effect: "A higher volatility makes the stress move bigger, which raises the margin and lowers the Inbuilt a little. The options themselves read their volatility from the surface, not from here.",
    tip: "Typing it marks it Edited.",
  },
  annualVol: {
    title: "Annual Volatility",
    what: "The same volatility on a yearly scale: the Daily Volatility times the square root of 365, about 19.1.",
    example: "16.8% a year is 0.88% a day.",
    typical: "About 10% to 28% for Nifty and Sensex.",
    limits: `${helpRange("annualVol")}.`,
    effect: "Typing it sets the Daily Volatility: the two always agree.",
  },

  // ------------------------------------------------------------------ 8 Margin And Desk Terms
  transactionCost: {
    title: "Transaction Cost",
    what: "The desk's cost of setting the product up, as a % of the notional, taken out on day one.",
    example: "2.25% of ₹100 crore is ₹2.25 crore.",
    typical: `${pct(DEFAULT_TERMS.transactionCost)} in Default Values.`,
    limits: `${helpRange("transactionCost")}.`,
    effect: "Each 1% more cost lowers the Inbuilt by about 1%.",
  },
  issuanceCost: {
    title: "Issuance Cost",
    what: "The cost of issuing the product, as a % of the notional, taken out on day one.",
    example: "0.13% of ₹100 crore is ₹13 lakh.",
    typical: `${pct(DEFAULT_TERMS.issuanceCost)} in Default Values.`,
    limits: `${helpRange("issuanceCost")}.`,
    effect: "Each 1% more cost lowers the Inbuilt by about 1%.",
  },
  marginCost: {
    title: "Margin Cost",
    what: "A cost of the margin charged up front, as a % of the notional, taken out on day one.",
    example: "1% of ₹100 crore is ₹1 crore.",
    typical: `${pct(DEFAULT_TERMS.marginCost)} in Default Values.`,
    limits: `${helpRange("marginCost")}.`,
    effect: "Each 1% more cost lowers the Inbuilt by about 1%. Under the As A Cost rule it is not used: that rule works the margin's cost out from the book.",
  },
  exposureMargin: {
    title: "Exposure Margin",
    what: "The exchange's extra margin on the day one hedge options, as a % of their value at the index level.",
    example: "5% on 12,800 hedge options at 82,500 is about ₹5.3 crore.",
    typical: `${pct(DEFAULT_TERMS.exposureMargin)} in Default Values.`,
    limits: `${helpRange("exposureMargin")}.`,
    effect: "A higher rate raises the margin, so less goes to the NBFC and the Inbuilt falls.",
  },
  futuresMargin: {
    title: "Futures Margin",
    what: "The margin on the futures the desk holds against the book's sensitivity to the index, as a % of their value.",
    example: "20% on futures worth ₹50 crore is ₹10 crore of margin.",
    typical: `${pct(DEFAULT_TERMS.futuresMargin)} in Default Values.`,
    limits: `${helpRange("futuresMargin")}.`,
    effect: "A higher rate raises the margin, so the Inbuilt falls.",
  },
  exchangeForwardRate: {
    title: "Exchange Forward Rate",
    what: "The growth rate used to value the day one hedge option as the exchange values it today, for its margin.",
    example: "3.48% grows the index forward at 3.48% a year in that valuation.",
    typical: `${pct(DEFAULT_TERMS.exchangeForwardRate)} in Default Values.`,
    limits: `${helpRange("exchangeForwardRate")}.`,
    effect: "It moves the hedge's margin only. In the default Accelerator a higher rate raises the margin and lowers the Inbuilt a little.",
  },
  exchangeDiscountRate: {
    title: "Exchange Discount Rate",
    what: "The rate used to discount the day one hedge option's value as the exchange values it today, for its margin.",
    example: "3.48% discounts the option's payoff back to today at 3.48% a year.",
    typical: `${pct(DEFAULT_TERMS.exchangeDiscountRate)} in Default Values.`,
    limits: `${helpRange("exchangeDiscountRate")}.`,
    effect: "It moves the hedge's margin only. In the default Accelerator a higher rate raises the margin slightly.",
  },
  stressedForwardRate: {
    title: "Stressed Forward Rate",
    what: "The growth rate used to value the day one hedge option after the stress move, for its margin.",
    example: "3.48% grows the stressed index forward at 3.48% a year.",
    typical: `${pct(DEFAULT_TERMS.stressedForwardRate)} in Default Values.`,
    limits: `${helpRange("stressedForwardRate")}.`,
    effect: "It moves the hedge's margin only. In the default Accelerator a higher rate lowers the margin and raises the Inbuilt a little.",
  },
  stressedDiscountRate: {
    title: "Stressed Discount Rate",
    what: "The rate used to discount the day one hedge option's value after the stress move, for its margin.",
    example: "3.48% discounts the stressed value back to today at 3.48% a year.",
    typical: `${pct(DEFAULT_TERMS.stressedDiscountRate)} in Default Values.`,
    limits: `${helpRange("stressedDiscountRate")}.`,
    effect: "It moves the hedge's margin only. In the default Accelerator a higher rate lowers the margin slightly.",
  },
  stressSigmas: {
    title: "Shock Sigmas",
    what: "How many typical daily moves the stress test drops the index by.",
    example: "6 sigmas over 2 days at 0.88% a day is a fall of about 7.5%: 6 times 0.88% times the square root of 2.",
    typical: `${num(DEFAULT_TERMS.stressSigmas)} in Default Values.`,
    limits: `${helpRange("stressSigmas")}.`,
    effect: "More sigmas make a bigger shock, which raises the margin and lowers the Inbuilt.",
    tip: "The shock must stay under 100%: the sigmas times the Daily Volatility times the square root of the days.",
  },
  stressDays: {
    title: "Shock Days",
    what: "Over how many days the stress move happens.",
    example: "2 days at 6 sigmas and 0.88% a day is a fall of about 7.5%.",
    typical: `${num(DEFAULT_TERMS.stressDays)} in Default Values.`,
    limits: `${helpRange("stressDays")}.`,
    effect: "More days make a bigger shock, which raises the margin and lowers the Inbuilt.",
  },
  stressVolMultiplier: {
    title: "Volatility Multiplier",
    what: "How much the volatility is raised in the stress test.",
    example: "1.25 turns an annual volatility of 16.8% into 21%.",
    typical: `${num(DEFAULT_TERMS.stressVolMultiplier)} in Default Values.`,
    limits: `${helpRange("stressVolMultiplier")}.`,
    effect: "A higher multiplier makes the stressed hedge dearer, which raises the margin and lowers the Inbuilt.",
  },
  marginRule: {
    title: "Margin Rule",
    what: "How the cash the desk keeps aside as margin is sized. The first choice reads the Mark To Market tab at no market move, its 0% row; Delta × Spot × Rate takes the book's exposure to the index times the Margin Rate; Fixed % Of Notional takes a set share; As A Cost keeps no margin and charges its cost to the product instead.",
    example: "Fixed % Of Notional at 30% sets ₹30 crore of ₹100 crore aside as margin.",
    typical: "The first choice, the Mark To Market tab's 0% row.",
    limits: "One of the four rules.",
    effect: "The more margin a rule sets aside, the less goes to the NBFC, and the lower the Inbuilt.",
    tip: "Each rule shows only the rates it reads.",
  },
  marginRate: {
    title: "Margin Rate",
    what: "The rate the chosen margin rule reads: the margin on each rupee of index exposure under Delta × Spot × Rate, or the share of the notional under Fixed % Of Notional, where it is called Margin Share Of Notional.",
    example: "Margin Share Of Notional 30% on ₹100 crore sets ₹30 crore aside.",
    typical: `${pct(DEFAULT_RULES.marginRate)} in Default Values.`,
    limits: `${helpRange("marginRate")}.`,
    effect: "A higher rate sets more margin aside, so the Inbuilt falls.",
  },
  marginFundingRate: {
    title: "Funding Rate",
    what: "Under the As A Cost rule: the yearly cost of funding the margin.",
    example: "3% a year on the margin the book needs.",
    typical: `${pct(DEFAULT_RULES.marginFundingRate)} in Default Values.`,
    limits: `${helpRange("marginFundingRate")}.`,
    effect: "A higher rate raises the product cost, so the Inbuilt falls.",
  },
  marginOutstandingRatio: {
    title: "Outstanding Ratio",
    what: "Under the As A Cost rule: the desk's outstanding margin over its outstanding structured products.",
    example: "0.25 means the margin outstanding is a quarter of the products outstanding.",
    typical: `${num(DEFAULT_RULES.marginOutstandingRatio)} in Default Values.`,
    limits: `${helpRange("marginOutstandingRatio")}.`,
    effect: "A higher ratio raises the cost the rule charges, so the Inbuilt falls.",
  },
  forwardGrowthRule: {
    title: "Forward Growth Rule",
    what: "Which growth rate each option's forward uses: this month's Forward Sell Rate for every leg, or a rate for each expiry.",
    example: "Valuation Month Fwd Sell Rate prices every leg with this month's Forward Sell Rate from Market Data.",
    typical: "Valuation Month Fwd Sell Rate.",
    limits: "Valuation Month Fwd Sell Rate; Per Expiry, As Day 1 O26; or Per Expiry Fwd Sell Rate.",
    effect: "Each rule gives other forwards, so every option price and the Inbuilt move.",
  },
  rateCapRule: {
    title: "Rate Cap While Selling Forward",
    what: "The highest discount rate a leg may use where the desk sells forward: the last point of the rate curve, or the buying cap plus 0.5%.",
    example: "Last Curve Point caps those legs at the longest rate on the curve.",
    typical: "Last Curve Point.",
    limits: "Last Curve Point or Buying Cap + 0.5%.",
    effect: "A lower cap lowers those legs' discount rate, which moves their prices and the Inbuilt.",
  },

  // ------------------------------------------------------------------ Market Data
  referencePrice: {
    title: "Reference Price",
    what: "The index level the volatility surface was marked at. The surface's columns are % of this price, so it decides which volatility each option reads.",
    example: "With a Reference Nifty Price of 26,000, the surface's 90% column is Nifty at 23,400.",
    typical: "The surface's own price; the Yahoo close on or before the 1st of its month only when the surface has none.",
    limits: "Above 0.",
    effect: "A higher Reference Price puts each strike in a lower column of the surface, so every option reads another volatility. The dividends do not change.",
    tip: "A price typed here is this desk's own: it shows Edited, resets with one click and is never saved to the shared surface.",
  },
} as const satisfies Record<string, FieldHelp>;

export type HelpKey = keyof typeof FIELD_HELP;

/** The fields of each numbered group, in the order the page shows them; the Guide prints them in this order. */
export const GROUP_FIELDS: Record<number, HelpKey[]> = {
  1: ["underlying", "valuationDate", "spot", "hedgeStrike", "startLevel", "fetchedAt"],
  2: ["productName", "notionalCr", "tenorDays", "coupon", "startLevelUplift", "startLevelRounding", "startLevelDirection", "startLevelOffset", "startLevelOffsetBefore", "roundRupeeStrikes"],
  3: ["expiryCount", "hedgeExpiryIndex", "expiryDate"],
  4: ["position", "strike", "level", "type", "side", "quantity", "override", "bidOffer"],
  5: ["row", "kind", "range", "amount", "pays", "payoffAnchor", "anchorValue", "cashPart", "returnRange", "protection", "lossLevel"],
  6: ["nbfcRate", "premiumRate", "marginGrowthRate"],
  7: ["dailyVol", "annualVol"],
  8: [
    "transactionCost",
    "issuanceCost",
    "marginCost",
    "exposureMargin",
    "futuresMargin",
    "exchangeForwardRate",
    "exchangeDiscountRate",
    "stressedForwardRate",
    "stressedDiscountRate",
    "stressSigmas",
    "stressDays",
    "stressVolMultiplier",
    "marginRule",
    "marginRate",
    "marginFundingRate",
    "marginOutstandingRatio",
    "forwardGrowthRule",
    "rateCapRule",
  ],
};

/** The help on Market Data. */
export const MARKET_FIELDS: HelpKey[] = ["referencePrice"];

/** What each numbered group does, behind the "i" in its header. */
export const GROUP_HELP: Record<number, GroupHelp> = {
  1: { title: INPUT_SECTIONS[0], summary: ["Pick the index the product follows and the day you are pricing it on.", "The app fetches the index level, and the product's 100% level is built from it."] },
  2: { title: INPUT_SECTIONS[1], summary: ["Set the size of the product, how long it lives and its headline Coupon.", "The Start Level fields set exactly how the 100% level is rounded from the spot."] },
  3: { title: INPUT_SECTIONS[2], summary: ["Choose the dates the index is read on to work out the client's return.", "Every option is split equally across these dates, and the return is their average."] },
  4: { title: INPUT_SECTIONS[3], summary: ["List the options the desk holds to deliver the payoff: Puts, Calls or Futures, bought or sold.", "Leave the quantities on Auto and they follow the Payoff Terms; Positions From Payoff fills the list for you."] },
  5: { title: INPUT_SECTIONS[4], summary: ["Describe what the client gets at maturity as simple pieces: Spreads, Slopes and Steps.", "The app finds where the payoff bends, the kinks, and how many options each bend needs."] },
  6: { title: INPUT_SECTIONS[5], summary: ["The rates the client's money and the desk's cash earn until maturity.", "Higher rates grow the pots faster, which leaves more room for the Inbuilt."] },
  7: { title: INPUT_SECTIONS[6], summary: ["How much the index swings from day to day, fetched from NSE.", "It sizes the day one hedge and the stress test; each option's own volatility comes from the surface."] },
  8: { title: INPUT_SECTIONS[7], summary: ["The desk's costs, the exchange margins and the settings of the stress test.", "Most products keep the defaults; change them only when the desk's terms change."] },
};
