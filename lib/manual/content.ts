import { compilePayoff, positionsFromPayoff, positionUnits } from "@/lib/engine/payoff";
import type { OptionPosition, PayoffAnchor, PayoffRow } from "@/lib/engine/types";
import { GROUP_FIELDS, GROUP_HELP, MARKET_FIELDS, type HelpKey } from "@/lib/manual/field-help";

/**
 * The Guide: one source for docs/MANUAL.md (lib/manual/markdown.ts), the Guide page on the Logic Atlas
 * (components/guide/guide-reader.tsx) and the Guide PDF (lib/pdf/guide-pdf.tsx). The help behind every "i" on the Inputs page
 * lives in lib/manual/field-help.ts and is printed here field by field, so the popovers, the page, the PDF and the Markdown say
 * the same. A test keeps docs/MANUAL.md equal to what this renders. Every worked example's kinks, positions and payoff table are
 * worked out here by the engine itself, so the Guide cannot drift from what the app does.
 *
 * Written for someone new to structured products first; the desk's technical detail sits in For The Desk boxes. All of it
 * follows the desk's copy rules, as the Guide page shows it in the app: no brackets, words spelled out, Title Case headings.
 */

export { FIELD_HELP, GROUP_HELP, HELP_LABELS, GROUP_LABEL, type HelpKey } from "@/lib/manual/field-help";

/** Tip: a shortcut. Example: a worked number. Desk: the technical detail a newcomer may skip. Watch: a common mistake. */
export type CalloutTone = "tip" | "example" | "desk" | "watch";

export type ManualBlock =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[] }
  /** Numbered steps, each with a short title. */
  | { kind: "steps"; items: Array<[title: string, text: string]> }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "callout"; tone: CalloutTone; title?: string; blocks: ManualBlock[] }
  /** The help of these fields, from lib/manual/field-help.ts, as the popovers show it. */
  | { kind: "fields"; keys: HelpKey[] }
  /** A numbered group's two-line summary, from the "i" in its header. */
  | { kind: "group"; step: number }
  | { kind: "glossary"; terms: Array<[term: string, meaning: string]> }
  | { kind: "faq"; items: Array<[question: string, answer: string]> }
  | { kind: "picture"; picture: "money" | "kinks" }
  | { kind: "story"; story: ManualStory }
  | { kind: "example"; example: ManualExample };

export type ManualPart = { number: number; title: string; summary: string };

export type ManualSection = {
  /** The anchor on the Guide page, and the target of the popovers' Read More link for the input steps. */
  id: string;
  title: string;
  level: 2 | 3;
  /** Set on the first section of each part. */
  part?: ManualPart;
  blocks: ManualBlock[];
};

export type ManualExample = {
  title: string;
  summary: string;
  rows: PayoffRow[];
  anchor: PayoffAnchor;
  /** Only where a Spread takes its participation from it. */
  coupon?: number;
  /** Absent: Positions From Payoff. */
  positions?: OptionPosition[];
  /** The start level the kinks are worked out at; 10,000 unless the reference product's own. */
  start?: number;
};

/** A worked example told as a story: what the client wants, then what is typed, what the app builds, and how it pays. */
export type ManualStory = {
  example: ManualExample;
  wants: string;
  /** The result in words; the returns at `levels` follow it, worked out by the engine. */
  result: string;
  levels: number[];
};

export const MANUAL_TITLE = "Hedging Sheet Guide";
export const MANUAL_SUBTITLE = "Structured Products In Plain Words, And How To Build Any Of Them On The Desk";

const pct = (x: number, d = 2) => `${+(x * 100).toFixed(d)}%`;
const num = (x: number, d = 4) => `${+x.toFixed(d)}`;
const lvl = (x: number) => `${+x.toFixed(4)}%`;

/** A payoff row in words, as it is typed on the Inputs page. */
function rowText(r: PayoffRow): string {
  if (r.kind === "spread") return `Spread From ${lvl(r.lower)} To ${lvl(r.upper)}, Participation ${r.participation == null ? "From Coupon" : pct(r.participation, 4)}`;
  if (r.kind === "slope") return `Slope From ${lvl(r.lower)} To ${r.upper == null ? "No Limit" : lvl(r.upper)}, Slope ${pct(r.slope, 4)}`;
  return `Step At ${lvl(r.level)}, Width ${lvl(r.band)}, Jump ${pct(r.size, 3)}`;
}

const anchorText = (a: PayoffAnchor) => `${a.kind === "plateau" ? "Return On The Top Plateau" : "Return At Start Level"} ${pct(a.value, 3)}`;

/** The levels every example's payoff table shows, % of start. */
const SKETCH_LEVELS = [0, 50, 70, 80, 85, 90, 100, 105, 110, 120, 125, 130, 140, 150, 200, 300];

export type ExampleFacts = {
  rows: string[];
  anchor: string;
  coupon: string | null;
  kinks: string[];
  /** Each kink's level %, Buy or Sell, and units, for the pictures. */
  kinkPoints: Array<{ level: number; side: "Buy" | "Sell"; units: number }>;
  positions: string[];
  /** [level %, return] at SKETCH_LEVELS. */
  table: Array<[number, number]>;
  /** The return every 1% from 0% to 300%, for the sketch. */
  curve: Array<[number, number]>;
};

/** What the app makes of an example's rows: its kinks and units, its positions, and its payoff. */
export function exampleFacts(ex: ManualExample): ExampleFacts {
  const start = ex.start ?? 10000;
  const curve = compilePayoff(ex.rows, ex.anchor, ex.coupon ?? NaN, start, true);
  const positions = ex.positions ?? positionsFromPayoff(curve);
  const units = positionUnits(curve, positions, ex.rows.length === 0);
  const ret = (level: number) => curve.termReturn(level / 100);
  const typeName = (t: OptionPosition["type"]) => (t === "C" ? "Call" : t === "F" ? "Futures" : "Put");
  const kinkPoints = [...curve.kinks].reverse().map((k) => ({ level: k, side: curve.deltaAt(k) < 0 ? ("Sell" as const) : ("Buy" as const), units: Math.abs(curve.deltaAt(k)) }));
  return {
    rows: ex.rows.map(rowText),
    anchor: anchorText(ex.anchor),
    coupon: ex.coupon != null ? pct(ex.coupon, 3) : null,
    kinks: kinkPoints.map((k) => `${lvl(k.level)} ${k.side} ${num(k.units)}`),
    kinkPoints,
    positions: positions.map((p, i) => {
      const u = units.units[i]!;
      return `${typeName(p.type)} At ${lvl(p.percent)}: ${Math.abs(u) < 1e-9 ? "No Quantity" : `${u < 0 ? "Sell" : "Buy"} ${num(Math.abs(u))}`}${p.type === "C" && units.parityFutures ? " With Its Parity Futures" : ""}`;
    }),
    table: SKETCH_LEVELS.map((l) => [l, ret(l)]),
    curve: Array.from({ length: 301 }, (_, l) => [l, ret(l)]),
  };
}

/** A story's four parts in words: the last two worked out by the engine from the example's rows. */
export function storyFacts(story: ManualStory): { wants: string; enter: string; builds: string; result: string } {
  const f = exampleFacts(story.example);
  const at = (l: number) => f.curve[l]![1];
  return {
    wants: story.wants,
    enter: `${f.rows.join("; ")}. Payoff Anchor: ${f.anchor}${f.coupon ? `, Coupon ${f.coupon}` : ""}.`,
    builds: `${f.kinks.length} ${f.kinks.length === 1 ? "kink" : "kinks"}, so Positions From Payoff makes: ${f.positions.join(" · ")}.`,
    result: `${story.result} ${story.levels.map((l) => `At ${l}%, ${pct(at(l))}`).join(" · ")}.`,
  };
}

const put = (percent: number, side: "B" | "S" | "" = "", quantity: number | null = null): OptionPosition => ({ percent, type: "P", side, quantity });
const call = (percent: number, side: "B" | "S" | "" = "", quantity: number | null = null): OptionPosition => ({ percent, type: "C", side, quantity });
const futures = (side: "B" | "S", quantity: number): OptionPosition => ({ percent: 100, type: "F", side, quantity });

/** The six reference products as rows, each at its own start level. tests/golden/manual-examples.test.ts ties them to the goldens. */
export const WORKBOOK_EXAMPLES: ManualExample[] = [
  {
    title: "3 Yr Protected Call, 23-Jun-2020",
    summary: "40% on the plateau above 107%; below it a Slope of 160%, the return falling 1.6% for each 1% the index falls, to a 100% loss at 19.5%.",
    rows: [{ kind: "slope", lower: 19.5, upper: 107, slope: 1.6 }],
    anchor: { kind: "plateau", value: 0.4 },
    start: 10500,
  },
  {
    title: "3 Yr Accelerator, 23-Jun-2020",
    summary: "1:1 from 100% to 113%, then the rest of the 60% Coupon to 121%; 20% protection, 1.2 below 80% to a floor at 16.67%.",
    rows: [
      { kind: "spread", lower: 100, upper: 113, participation: 1 },
      { kind: "spread", lower: 113, upper: 121, participation: null },
      { kind: "step", level: 80, band: 2, size: 0.24 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.2 },
      { kind: "slope", lower: 0, upper: 100 / 6, slope: -1.2 },
    ],
    anchor: { kind: "start", value: 0 },
    coupon: 0.6,
    start: 10700,
  },
  {
    title: "3 Yr Magnifier, 23-Jun-2020",
    summary: "A 0.01% first Spread, so the second takes the 50% Coupon from 100.01% to 111%; 20% protection at 1.1. At a start of 10,700 the first Spread is one rupee point wide, so 100% holds 1.07 units.",
    rows: [
      { kind: "spread", lower: 100, upper: 100.01, participation: 1 },
      { kind: "spread", lower: 100.01, upper: 111, participation: null },
      { kind: "step", level: 80, band: 2, size: 0.22 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.1 },
      { kind: "slope", lower: 0, upper: 100 / 11, slope: -1.1 },
    ],
    anchor: { kind: "start", value: 0 },
    coupon: 0.5,
    start: 10700,
  },
  {
    title: "Portfolio Insurance Product 3 Yr, 13-Oct-2021",
    summary: "Portfolio insurance: 4.4 times the fall from 100% to 80%, so 88% at 80% and below. Two Puts.",
    rows: [{ kind: "slope", lower: 80, upper: 100, slope: -4.4 }],
    anchor: { kind: "start", value: 0 },
    start: 18100,
  },
  {
    title: "3 Yr Range Bound Magnifier, 13-Jul-2021",
    summary: "1:1 from 106% to 110%, the rest of the 59% Coupon to 112%; 30% of it given back from 135% to 140% by two real Calls; 20% protection at 1.25, then 0.25 below 70%.",
    rows: [
      { kind: "spread", lower: 106, upper: 110, participation: 1 },
      { kind: "spread", lower: 110, upper: 112, participation: null },
      { kind: "step", level: 80, band: 2, size: 0.25 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.25 },
      { kind: "slope", lower: 0, upper: 70, slope: -1 },
      { kind: "spread", lower: 135, upper: 140, participation: -6 },
    ],
    anchor: { kind: "start", value: 0 },
    coupon: 0.59,
    positions: [call(140), call(135), put(112), put(110), put(106), put(80), put(78), put(70)],
    start: 16000,
  },
  {
    title: "Draft Hedging Sheet, 23-Jul-2019: Uncapped Accelerator",
    summary: "1.5 from 100% to 113%, 13.5 to the 60% Coupon at 116%, then flat to 160% and 1:1 with no upper limit above; 15% protection at 1.4.",
    rows: [
      { kind: "spread", lower: 100, upper: 113, participation: 1.5 },
      { kind: "spread", lower: 113, upper: 116, participation: 13.5 },
      { kind: "step", level: 85, band: 2, size: 0.21 },
      { kind: "slope", lower: 0, upper: 85, slope: 1.4 },
      { kind: "slope", lower: 0, upper: 200 / 7, slope: -1.4 },
      { kind: "slope", lower: 160, upper: null, slope: 1 },
    ],
    anchor: { kind: "start", value: 0 },
    positions: [call(160), put(116), put(113), put(100), put(85), put(83), put(200 / 7)],
    start: 11500,
  },
  {
    title: "Nifty Ranger Customized, 3-Feb",
    summary: "1:1 from 100% to 108%, 32 to the 72% Coupon at 110%, given back 1:1 from 145% until the 300% Call stops it; 20% protection at 1.4. As priced, the client loses principal from about 217%.",
    rows: [
      { kind: "spread", lower: 100, upper: 108, participation: 1 },
      { kind: "spread", lower: 108, upper: 110, participation: 32 },
      { kind: "step", level: 80, band: 2, size: 0.28 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.4 },
      { kind: "slope", lower: 0, upper: 200 / 7, slope: -1.4 },
      { kind: "slope", lower: 145, upper: 300, slope: -1 },
    ],
    anchor: { kind: "start", value: 0 },
    positions: [call(300), call(145), put(110), put(108), put(100), put(80), put(78), put(200 / 7)],
    start: 11800,
  },
];

/** The owner's pasted panel of 29 Nov 2026: G0's rows. */
export const OWNER_EXAMPLE: ManualExample = {
  title: "The Default Accelerator, Row By Row",
  summary: "2% from 125% to 127%, the rest of the 102.5% Coupon to 137%; 15% protection, a slope of 160% below 85% and 60% below 70%. Cash Part 102.50%, Return Range 102.50% To −90.00%, Level Of A 100% Loss Never, and no futures left over.",
  rows: [
    { kind: "spread", lower: 125, upper: 127, participation: 1 },
    { kind: "spread", lower: 127, upper: 137, participation: null },
    { kind: "step", level: 85, band: 1, size: 0.24 },
    { kind: "slope", lower: 0, upper: 85, slope: 1.6 },
    { kind: "slope", lower: 0, upper: 70, slope: -1 },
  ],
  anchor: { kind: "start", value: 0 },
  coupon: 1.025,
};

/** Products from the catalog test, tests/catalog.test.ts, at a start of 10,000. */
export const CATALOG_EXAMPLES: ManualExample[] = [
  { title: "Capital Protected Call, Uncapped", summary: "0.8 times the rise, no cap, capital protected.", rows: [{ kind: "slope", lower: 100, upper: null, slope: 0.8 }], anchor: { kind: "start", value: 0 } },
  { title: "Capital Protected Call, Capped At 30%", summary: "1:1 up to 30%, capital protected.", rows: [{ kind: "spread", lower: 100, upper: 130, participation: 1 }], anchor: { kind: "start", value: 0 } },
  {
    title: "Twin Win At Maturity, 70% Barrier",
    summary: "The absolute return while the final level is at or above 70%; below it, the fall 1:1.",
    rows: [
      { kind: "slope", lower: 70, upper: 100, slope: -1 },
      { kind: "slope", lower: 100, upper: null, slope: 1 },
      { kind: "step", level: 70, band: 1, size: 0.6 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
    anchor: { kind: "start", value: 0 },
  },
  {
    title: "Range Bound: 8% Between 90% And 110%",
    summary: "A digital range at maturity: 8% if the final level is from 90% to below 110%, else 0, capital protected.",
    rows: [
      { kind: "step", level: 90, band: 1, size: 0.08 },
      { kind: "step", level: 110, band: 1, size: -0.08 },
    ],
    anchor: { kind: "start", value: 0.08 },
  },
  {
    title: "Barrier Reverse Convertible, 70% Barrier At Maturity",
    summary: "A 10% coupon; below 70% at maturity the client also takes the whole fall.",
    rows: [
      { kind: "step", level: 70, band: 1, size: 0.3 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
    anchor: { kind: "start", value: 0.1 },
  },
  {
    title: "Bonus Certificate At Maturity",
    summary: "At least 20% while the final level is at or above 70%, the rise above 120% 1:1; below 70% the fall 1:1.",
    rows: [
      { kind: "slope", lower: 120, upper: null, slope: 1 },
      { kind: "step", level: 70, band: 1, size: 0.5 },
      { kind: "slope", lower: 0, upper: 70, slope: 1 },
    ],
    anchor: { kind: "start", value: 0.2 },
  },
  {
    title: "Airbag",
    summary: "1:1 up to 50%; protected to 80%; below 80% the loss is cushioned to final ÷ 80% − 1.",
    rows: [
      { kind: "spread", lower: 100, upper: 150, participation: 1 },
      { kind: "slope", lower: 0, upper: 80, slope: 1.25 },
    ],
    anchor: { kind: "start", value: 0 },
  },
  {
    title: "Step Up Ladder",
    summary: "5% at 100%, 10% at 110%, 15% at 120%: three digitals.",
    rows: [
      { kind: "step", level: 100, band: 1, size: 0.05 },
      { kind: "step", level: 110, band: 1, size: 0.05 },
      { kind: "step", level: 120, band: 1, size: 0.05 },
    ],
    anchor: { kind: "start", value: 0.05 },
  },
  {
    title: "Bearish Protected",
    summary: "2% plus 1.5 times the fall below 90%, capital protected.",
    rows: [{ kind: "slope", lower: 0, upper: 90, slope: -1.5 }],
    anchor: { kind: "start", value: 0.02 },
  },
  {
    title: "Partial Protection 90%, 70% Uncapped Upside",
    summary: "At most a 10% loss; 0.7 times the rise, no cap.",
    rows: [
      { kind: "slope", lower: 90, upper: 100, slope: 1 },
      { kind: "slope", lower: 100, upper: null, slope: 0.7 },
    ],
    anchor: { kind: "start", value: 0 },
  },
  {
    title: "Seagull, Typed As Positions",
    summary: "No payoff rows: long futures, buy a 95% Put, sell an 85% Put and a 110% Call, each quantity typed.",
    rows: [],
    anchor: { kind: "start", value: 0 },
    positions: [futures("B", 1), put(95, "B", 1), put(85, "S", 1), call(110, "S", 1)],
  },
];

const catalog = (title: string): ManualExample => CATALOG_EXAMPLES.find((e) => e.title === title)!;

/** The catalog products told as stories, in the order a newcomer meets them. */
export const STORIES: ManualStory[] = [
  {
    example: catalog("Capital Protected Call, Capped At 30%"),
    wants: "A careful client wants their money safe whatever happens, and a share in the market's rise, up to 30% over the term.",
    result: "The client never gets back less than their money, and gains one for one with the index up to a 30% rise.",
    levels: [80, 100, 115, 130, 150],
  },
  {
    example: catalog("Bonus Certificate At Maturity"),
    wants: "A client who expects the market to hold up wants a sure 20% unless the index falls a long way, and all of the rise above 120%.",
    result: "At least 20% while the index ends at 70% or higher, the rise one for one above 120%, and the fall one for one below 70%.",
    levels: [60, 70, 100, 120, 150],
  },
  {
    example: catalog("Range Bound: 8% Between 90% And 110%"),
    wants: "A client who expects a calm market wants 8% if the index ends close to where it started, and their money back whatever happens.",
    result: "8% if the index ends from 90% to just below 110%, and their money back anywhere else.",
    levels: [80, 90, 100, 110, 130],
  },
  {
    example: catalog("Airbag"),
    wants: "A client happy to take some risk wants the rise up to 50%, and a cushion if the market falls: no loss down to 80%, and a softer loss below it.",
    result: "One for one up to a 50% gain, no loss down to 80%, and below 80% a loss of the final level over 80%, less 1.",
    levels: [40, 80, 100, 150, 170],
  },
  {
    example: catalog("Twin Win At Maturity, 70% Barrier"),
    wants: "A client who expects a big move but cannot say which way wants to gain from a rise or a fall, so long as the index does not end below 70%.",
    result: "The size of the move, up or down, while the index ends at 70% or higher; below 70%, the fall one for one.",
    levels: [60, 70, 90, 100, 130],
  },
];

/** Where ₹100 of client money goes on day one, in round numbers from the default Accelerator: the picture in What Is A Structured Product. */
export const MONEY_PICTURE = {
  dayOne: [
    { label: "Deposit With The NBFC", value: 56.2, grows: "NBFC Rate" },
    { label: "Exchange Margin", value: 32.3, grows: "Margin Growth Rate" },
    { label: "Inbuilt, The Desk's Share", value: 9.1, grows: "Kept On Day One" },
    { label: "Costs", value: 2.4, grows: "Paid On Day One" },
  ],
  premium: { label: "Option Premium Received", value: 51.9, grows: "Premium Growth Rate" },
  maturity: {
    label: "Paid At Maturity",
    value: 202.5,
    parts: [
      { label: "Deposit, Grown", value: 84.7 },
      { label: "Premium, Grown", value: 72.5 },
      { label: "Margin, Grown", value: 45.3 },
    ],
  },
} as const;

const sectionTable = (rows: string[][]): ManualBlock => ({ kind: "table", head: ["Field", "Meaning", "Units And Range", "Default", "How It Moves The Outputs"], rows });

export const MANUAL: ManualSection[] = [
  // ================================================================== Part 1
  {
    id: "how-to-use",
    title: "How To Use This Guide",
    level: 2,
    part: { number: 1, title: "Start Here", summary: "Structured products in plain words, what the Hedging Sheet does with them, and your first product in five steps." },
    blocks: [
      { kind: "p", text: "This guide is for anyone who prices, checks or explains the desk's structured products, whether this is your first day or your thousandth product. It starts in plain words and adds the desk's detail as it goes." },
      { kind: "p", text: "Every field on the Inputs page has an i beside it. Press it for the same help this guide gives, in a small popup: what the field is, an example, its typical value and limits, and what changes when you raise or lower it." },
      {
        kind: "table",
        head: ["Box", "What It Holds"],
        rows: [
          ["Tip", "A shortcut, or a better way to do something."],
          ["Example", "A worked number, in context."],
          ["Watch Out", "A common mistake, and how to avoid it."],
          ["For The Desk", "The technical detail. Skip it on a first read."],
        ],
      },
    ],
  },
  {
    id: "what-is",
    title: "What Is A Structured Product?",
    level: 2,
    blocks: [
      { kind: "p", text: "A structured product is an investment whose return follows a stock market index, such as the Nifty or the Sensex, through a formula agreed on the first day. The client invests a sum for a fixed time, often three to five years. At the end they get back an amount that depends on where the index ends up, measured as a % of where it started." },
      {
        kind: "callout",
        tone: "example",
        title: "The Desk's Default Accelerator, In Words",
        blocks: [
          { kind: "p", text: "The client invests ₹1 crore for 1,940 days, about five years and four months. If the Sensex ends anywhere from 85% to 125% of where it started, they get their ₹1 crore back. If it ends at 137% or higher, they get their ₹1 crore back plus 102.5%: ₹2.025 crore in all. Between 125% and 137% the gain climbs steeply towards that." },
          { kind: "p", text: "Below 85% they lose: 24% at once, then 1.6% more for every point lower, easing to 0.6% a point below 70%. The worst case is a loss of 90%." },
        ],
      },
      { kind: "p", text: "How can the desk promise that? It splits the client's money into pieces, each with its own job:" },
      {
        kind: "list",
        items: [
          "Most of it goes to an NBFC, a non-bank lender, as a deposit that grows at the NBFC Rate until maturity.",
          "Options on the index are bought and sold so that at maturity they pay, or take away, exactly the part of the return that depends on the index. Selling options brings in a premium, which also grows until maturity.",
          "Some cash sits with the exchange as margin, the deposit it asks for while the options are open; it grows too.",
          "Costs are paid, and the rest is the Inbuilt: the desk's share, set aside on day one.",
        ],
      },
      { kind: "picture", picture: "money" },
      {
        kind: "callout",
        tone: "desk",
        blocks: [
          { kind: "p", text: "The notional is the mobilisation. The deposit with the NBFC, the option premium and the margin are the three pots; at maturity they grow to the Cash Part times the notional, and the goal seek solves the Inbuilt that makes them do so exactly. The picture's round numbers come from the default Accelerator on the built in surface; a live run gives its own." },
        ],
      },
    ],
  },
  {
    id: "what-it-does",
    title: "What Does This Sheet Do?",
    level: 2,
    blocks: [
      { kind: "p", text: "You describe the product; the Hedging Sheet works out how the desk delivers it, and what the desk can keep. In order, it:" },
      {
        kind: "steps",
        items: [
          ["Reads The Payoff", "You describe what the client gets at maturity, as Payoff Terms rows."],
          ["Builds The Option Book", "It finds where the payoff bends and the options each bend needs: the Option Positions."],
          ["Prices Every Option", "Each option is priced from the volatility surface on Market Data, on every observation expiry: the Pricer tab."],
          ["Solves The Inbuilt", "It finds the Inbuilt that lets the deposit, the premium and the margin grow to exactly what the payoff needs: the Summary Sheet."],
          ["Plans The Hedge And The Margin", "It sizes the day one vega hedge and the margin under market stress: the Day 1 Vega Hedge and Mark To Market tabs."],
          ["Writes It Up", "The Product Description sets out the client's return at every level, and every tab downloads as Excel or PDF."],
        ],
      },
      {
        kind: "table",
        head: ["Tab", "What It Shows"],
        rows: [
          ["Inputs", "The eight input steps, and Run Simulation."],
          ["Summary Sheet", "The terms, the solved Inbuilt, the Greeks, the option legs and the vega hedge."],
          ["Pricer", "Every option leg on every expiry: its strike, rates, volatility, price and Greeks."],
          ["Product Description", "The client's return at every level, the pots and the internal rate of return."],
          ["Day 1 Vega Hedge", "The hedge option the desk trades on day one, and its margin."],
          ["Mark To Market", "The margin the book needs as the index moves from a 50% fall to a 20% rise."],
          ["Market Data", "The volatility surface and the surface parameters every option is priced with."],
          ["Logic Atlas", "How the product flows from the inputs to the outputs, and this Guide."],
        ],
      },
    ],
  },
  {
    id: "first-product",
    title: "Your First Product In 5 Steps",
    level: 2,
    blocks: [
      {
        kind: "steps",
        items: [
          ["Choose How To Start", "Default Values fills the desk's default Accelerator with today's close and today's date; Blank Inputs starts every field empty."],
          ["Pick The Index And The Date", "In Underlying And Market pick Nifty or Sensex and the Valuation Date. The spot is fetched for you."],
          ["Set The Terms And The Dates", "In Product Terms set the Notional, the Tenor and the Coupon. In Observation Expiries set how many dates the index is read on, and when."],
          ["Describe The Payoff", "In Payoff Terms add Spreads, Slopes and Steps until the Return Range and the Protection match the term sheet, then press Positions From Payoff."],
          ["Run Simulation", "Check the Rates, the Volatility and the Desk Terms, then press Run Simulation. The Summary Sheet opens with the Inbuilt."],
        ],
      },
      { kind: "callout", tone: "tip", blocks: [{ kind: "p", text: "Each step opens once the one before it is filled. Press the i beside any field for what it means, an example and its limits." }] },
      { kind: "callout", tone: "watch", blocks: [{ kind: "p", text: "Only Run Simulation prices. Every change recomputes the kinks, the quantities and the Cash Part at once, but the output tabs keep the last run until you run again, and say Inputs Changed · Run Again." }] },
    ],
  },

  // ================================================================== Part 2
  {
    id: "eight-steps",
    title: "The Eight Input Steps",
    level: 2,
    part: { number: 2, title: "The Inputs, Step By Step", summary: "Every field of the eight input steps: what it is, an example, its typical value and limits, and what moves when you change it." },
    blocks: [
      { kind: "p", text: "The Inputs page has eight steps, in this order. Each step opens once the one before it is filled. Blank Inputs starts every field empty; Default Values fills the desk's default Accelerator with the live close and today's date." },
      { kind: "table", head: ["Step", "What It Does"], rows: Object.entries(GROUP_HELP).map(([step, g]) => [`${step} ${g.title}`, g.summary.join(" ")]) },
      { kind: "callout", tone: "tip", blocks: [{ kind: "p", text: "Levels are % of the Start Level. A % field is typed in % points and shown with its % sign. A value that breaks a rule is corrected to the nearest valid one when you leave the field, with a note under it; text that is no number goes back to the last value with a popup." }] },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "Option Positions open once every expiry is in, and Payoff Terms with them: no position yet is fine, because Positions From Payoff fills them from the rows. Rates, Volatility and Margin And Desk Terms open once there is a position and every payoff row is filled. Every change recomputes the kinks, the quantities and the cash part at once; only Run Simulation prices." }] },
    ],
  },
  {
    id: "step-1",
    title: "1 Underlying And Market",
    level: 2,
    blocks: [
      { kind: "group", step: 1 },
      { kind: "fields", keys: GROUP_FIELDS[1]! },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The Underlying sets the expiry weekday, the last Tuesday for Nifty and the last Thursday for Sensex, the hedge strike rule and the surface's Reference Price. The Valuation Date sets every day count, the forward month and the default expiries. The Spot sets the Start Level, every rupee strike and every option price." }] },
    ],
  },
  {
    id: "step-2",
    title: "2 Product Terms",
    level: 2,
    blocks: [
      { kind: "group", step: 2 },
      { kind: "fields", keys: GROUP_FIELDS[2]! },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The Start Level is the spot times one plus the uplift, rounded as these fields say. The older desk products round down to 100 and add 100 points after rounding, or add 150 points to the spot and round up to 100 before it. Rupee Strikes set every strike in points, and so the units of a Spread or a Step." }] },
    ],
  },
  {
    id: "step-3",
    title: "3 Observation Expiries",
    level: 2,
    blocks: [
      { kind: "group", step: 3 },
      { kind: "fields", keys: GROUP_FIELDS[3]! },
      { kind: "callout", tone: "desk", title: "Averaging", blocks: [{ kind: "p", text: "Each position is split equally over the expiries, 1 ÷ n at each, in two halves. The book then pays the average of the payoff at each date, which is exactly an average of returns, and the desk's strip hedge of a payoff on the average level. Any count from 1 to 120 and any spacing works." }] },
    ],
  },
  {
    id: "step-4",
    title: "4 Option Positions",
    level: 2,
    blocks: [
      { kind: "group", step: 4 },
      { kind: "fields", keys: GROUP_FIELDS[4]! },
      { kind: "callout", tone: "tip", title: "Positions From Payoff And Bulk Edit", blocks: [{ kind: "p", text: "Positions From Payoff puts one automatic Put at each kink, and a Futures position when the payoff keeps rising. It needs every row filled, replaces the positions, and sits under the Payoff Terms rows too. Bulk Edit pastes 1 to 100 lines of Level %, then Put, Call or Futures, then Buy Or Sell and Quantity, and also replaces the positions." }] },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The Quantity is in units per Start Level of notional. Automatic is the change in the payoff's slope at the strike, measured on the rupee strikes. A Call where the payoff wants a Put carries its parity futures, so it pays as the Put. Bid Or Offer moves the leg's rate cap, its dividend factor and its volatility add-on." }] },
    ],
  },
  {
    id: "step-5",
    title: "5 Payoff Terms",
    level: 2,
    blocks: [
      { kind: "group", step: 5 },
      { kind: "p", text: "Any number of rows, up to 100, in any order and independent of the positions. Each row adds a slope over a range of levels and the rows add up, so they may overlap." },
      { kind: "fields", keys: GROUP_FIELDS[5]! },
      {
        kind: "callout",
        tone: "desk",
        title: "The Three Kinds Of Row",
        blocks: [
          {
            kind: "table",
            head: ["Row", "What It Pays", "Kinks", "Default Values"],
            rows: [
              ["Spread", "Its Participation times its width, To less From, in % points; a participation from −10,000% to 10,000%, negative for a give-back, or From Coupon for one Spread", "One at each end", "From 100% to 110% at 100%"],
              ["Slope", "Its Slope from From to To exactly; a blank To is an uncapped rise or fall", "One at each end", "From 0% to 85% at 100%"],
              ["Step", "A Jump at its At level, spread over its Width of % points below it, of either sign", "Two, at At and at At less Width: a digital", "At 85%, Width 1%, Jump 24%"],
            ],
          },
          { kind: "p", text: "The line under the rows adds them up at their top against the Coupon. The Kinks line under the fields lists each level where the slope changes and the units it needs: the quantity of the position there. Cash Part is the goal seek's target. A Slope of 100% is one unit of slope: the return moves 1% for each 1% the index moves." },
        ],
      },
    ],
  },
  {
    id: "step-6",
    title: "6 Rates",
    level: 2,
    blocks: [
      { kind: "group", step: 6 },
      { kind: "fields", keys: GROUP_FIELDS[6]! },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The Premium Growth Rate is linked to the valuation month's Forward Sell Rate plus the Premium Rate Spread, as the desk has always set it: 6.6% plus 1% is 7.6% for November 2026. Typed over, it stays as typed; Auto links it again. The rate curve's linked points follow it." }] },
    ],
  },
  {
    id: "step-7",
    title: "7 Volatility",
    level: 2,
    blocks: [
      { kind: "group", step: 7 },
      { kind: "fields", keys: GROUP_FIELDS[7]! },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The Daily Volatility is NSE FOVOLT for the date; when the file cannot be read, FOVOLT's own rule is run on the Yahoo closes. It drives the Day 1 vega hedge and the stress moves. Each leg's own volatility comes from the surface on Market Data, plus the bump; the Pricer tab can override a leg's." }] },
    ],
  },
  {
    id: "step-8",
    title: "8 Margin And Desk Terms",
    level: 2,
    blocks: [
      { kind: "group", step: 8 },
      { kind: "fields", keys: GROUP_FIELDS[8]! },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "The costs feed the product cost and the Inbuilt. The margins, the exchange and stressed rates and the shock settings size the Day 1 Vega Hedge's margin and the Mark To Market table. Margin Rate, Funding Rate and Outstanding Ratio show only under the rule that reads them; As A Cost moves the margin into the product cost. The Rate Cap While Selling Forward is the surface parameters' O2 cap." }] },
    ],
  },
  {
    id: "market-data",
    title: "Market Data",
    level: 2,
    blocks: [
      { kind: "p", text: "Market Data holds what the options are priced with: the volatility surface, a grid of volatilities by expiry and strike, and the surface parameters, such as the bump, the margins, the forward sell rate, the rate caps, the rate curve and the dividends. The surface is shared with the Unwinding and Swap desks." },
      { kind: "fields", keys: MARKET_FIELDS },
      {
        kind: "callout",
        tone: "desk",
        blocks: [
          { kind: "p", text: "Upload Surface and Edit Surface save it for every desk and need the Desk Key. Surface Parameters are this desk's and also need the Desk Key to save; their Reference Nifty and Sensex Prices belong to the surface, so a change to them is saved for every desk, as an edited grid is." },
          { kind: "p", text: "The Reference Nifty and Sensex Prices are the levels the desk marked the surface at, stored with it from its file or from Surface Parameters. They stand for the surface's own month and for any month it is carried into, since its volatilities were marked at its own level. Only for an index the surface carries no price for, the Yahoo close on or before the 1st of the surface's month stands in, shown and priced but never stored. Market Data says which each is: From The Surface, or Yahoo Close On The 1st, No Surface Price. An upload whose file carries no Reference Price keeps the one stored with that month's surface." },
          sectionTable([
            ["Reference Nifty Price, Reference Sensex Price", "The 100% anchor of the surface's strike columns", "Above 0", "The surface's own price; the Yahoo close on or before the 1st of its month only when it has none", "Every leg's volatility and the Reference Strikes, never the dividends: both indices price the dividend list as entered. A price typed on Market Data is this desk's own: it shows Edited, resets with one click to the surface's price or the Yahoo close beneath it, prices every run, is recorded as Edited in the Inputs and Audit exports, and is never saved to the shared surface"],
            ["Volatility Surface", "Volatility by expiry and strike, in %", "Above 0, at most 200", "The shared surface", "Every leg's volatility: across the strikes, then linear in days between expiries"],
            ["Surface Parameters", "Reference Nifty and Sensex Prices, Bid Or Offer, bump, margins, forward sell rate, caps, rate curve, dividends", "As shown; a Reference Price above 0 or blank", "This month's saved values", "Every leg's rates and margins; the Reference Prices, every leg's volatility"],
          ]),
        ],
      },
    ],
  },

  // ================================================================== Part 3
  {
    id: "rows-to-options",
    title: "From Payoff Rows To Option Positions",
    level: 2,
    part: { number: 3, title: "How The Payoff Becomes Options", summary: "A picture first: the payoff is a line, every bend in it is an option, and the size of the bend is how many." },
    blocks: [
      { kind: "p", text: "Think of the payoff as a line on a chart. Across the bottom is where the index ends, as a % of the Start Level; up the side is the client's return. The rows draw that line piece by piece. Wherever the line bends, the desk needs an option at that level, and the sharper the bend, the more units." },
      { kind: "picture", picture: "kinks" },
      {
        kind: "steps",
        items: [
          ["Draw The Line", "Each row adds a slope over its range, and the rows add up."],
          ["Find The Bends", "A kink is a level where the total slope changes."],
          ["Count The Units", "The units at a kink are the slope above it less the slope below it: Buy when that is positive, Sell when it is negative."],
          ["Put An Option There", "A Put or a Call at the kink's strike bends the payoff by one unit for each unit held."],
          ["Close The Top", "Above the highest kink the line must be flat, or a Call or a Futures position must carry it."],
        ],
      },
      {
        kind: "table",
        head: ["Range", "Rows Active", "Slope"],
        rows: [
          ["0% To 70%", "Slope 160% and Slope −100%", "60%"],
          ["70% To 84%", "Slope 160%", "160%"],
          ["84% To 85%", "Slope 160% and the Step: a Jump of 24% over a Width of 1% is 2,400%", "2,560%"],
          ["85% To 125%", "None", "0%"],
          ["125% To 127%", "Spread at a Participation of 100%", "100%"],
          ["127% To 137%", "Spread From Coupon: 102.5% less 2%, over 10%, is 1,005%", "1,005%"],
          ["Above 137%", "None", "0%"],
        ],
      },
      { kind: "p", text: "Worked through for the default Accelerator, the slope above less the slope below at each end, where 100% of slope is one unit: 70% Buys 160% − 60% = 1 unit; 84% Buys 2,560% − 160% = 24 units; 85% Sells 25.6; 125% Buys 1; 127% Buys 1,005% − 100% = 9.05 units; 137% Sells 10.05. Above 137% the slope is 0, so no futures are left." },
      {
        kind: "callout",
        tone: "desk",
        title: "The Rules In Full",
        blocks: [
          {
            kind: "list",
            items: [
              "1. Each row adds a slope over its range. A Slope adds its slope. A Spread adds its participation; in the book it is spread over the rupee strikes of its ends, so its pay is exact. A Step adds its Jump over its Width of % points below its At level: a digital.",
              "2. The slopes add up on every range between row ends. The Payoff Anchor fixes the height: the return at 100%, or on the plateau above every row.",
              "3. A kink is a level where the total slope changes. The units there are the slope above less the slope below: Buy when positive, Sell when negative.",
              "4. A Put and a Call both change the slope by +1 per unit across their strike, so either can sit at a kink. A Call where the payoff wants a Put carries its parity futures and pays as the Put; a Put and a Call at one strike split the units so no futures are left.",
              "5. The slope above the highest kink needs a Call or a Futures position, or the payoff is unbounded with nothing to hold it. Positions From Payoff adds a Futures at 100% when it is not 0.",
              "6. The Cash Part, A − 1, is what the payoff pays at 100% less what the book pays there. The goal seek solves the Inbuilt so the pots pay it.",
            ],
          },
        ],
      },
      { kind: "example", example: OWNER_EXAMPLE },
    ],
  },
  {
    id: "positions-directly",
    title: "Entering Option Positions Directly",
    level: 2,
    blocks: [
      { kind: "p", text: "With no payoff rows, the positions are the product: add each one, pick Put, Call or Futures and Buy or Sell, turn Override on and type its quantity in units per Start Level of notional. A Call is a real call. The pots return the notional, and the payoff is the book's own." },
      { kind: "callout", tone: "watch", blocks: [{ kind: "p", text: "With payoff rows, leave the quantities automatic: they follow the payoff. A typed quantity is kept as typed, and the Payoff Terms warn how far it moves the book off the payoff." }] },
      { kind: "example", example: CATALOG_EXAMPLES[CATALOG_EXAMPLES.length - 1]! },
    ],
  },
  {
    id: "replicate-any",
    title: "How To Replicate Any Option Structure",
    level: 2,
    blocks: [
      {
        kind: "steps",
        items: [
          ["Draw It", "Draw the payoff at maturity against the final level, as % of the start level."],
          ["Cut It Into Pieces", "Break it into straight pieces. A piece between two levels is a Slope; a piece that pays a fixed amount over a range is a Spread; a jump is a Step with a small Width."],
          ["Fix Its Height", "Set the Payoff Anchor to the return at 100%, or to the return on the top plateau when that is what the term sheet states."],
          ["Leave The Coupon's Rest", "If the term sheet states the Coupon and not one Spread's participation, leave that Participation blank and press Fill From Coupon: the cell then reads From Coupon."],
          ["Check It", "Check the Kinks, Return Range, Protection and Level Of A 100% Loss against the term sheet."],
          ["Build The Book", "Press Positions From Payoff, or type the positions you want: any Puts, Calls or Futures at the kinks. No Residual Futures warning may show under the rows."],
          ["Price It", "Run Simulation."],
        ],
      },
      { kind: "callout", tone: "desk", blocks: [{ kind: "p", text: "Static options on one index replicate any payoff of its level at maturity: every European, at maturity structure on a single underlying. Spread over several observation expiries, the book pays the average of the payoffs at those dates: exact for a product that pays an average of returns, and only a strip hedge for a payoff on the average level." }] },
    ],
  },

  // ================================================================== Part 4
  {
    id: "stories",
    title: "Worked Examples: Stories From The Desk",
    level: 2,
    part: { number: 4, title: "Worked Examples", summary: "Real products, from what the client asks for to what the app builds, with a picture of every payoff." },
    blocks: [
      { kind: "p", text: "Each story starts with what the client wants, then shows what is typed on the Inputs page, what the app builds from it and how the product pays. Every number is worked out by the app itself, at a start level of 10,000." },
      ...STORIES.map((story): ManualBlock => ({ kind: "story", story })),
    ],
  },
  {
    id: "catalog",
    title: "Worked Examples: The Product Catalog",
    level: 2,
    blocks: [
      { kind: "p", text: "More products the desk may be asked for, at a start level of 10,000. Each is tested against its own formula from 0% to 300%." },
      ...CATALOG_EXAMPLES.filter((e) => !STORIES.some((s) => s.example === e) && e !== CATALOG_EXAMPLES[CATALOG_EXAMPLES.length - 1]).map((example): ManualBlock => ({ kind: "example", example })),
    ],
  },
  {
    id: "references",
    title: "Worked Examples: The Six Reference Products",
    level: 2,
    blocks: [
      { kind: "p", text: "The six products the desk priced before the app, each as Payoff Terms rows at its own start level. The kinks and quantities are each reference's own Pricer row 47, and the payoff matches its Product Description at every level, tested from 0% to 300% in 0.5% steps." },
      {
        kind: "table",
        head: ["Reference", "Products"],
        rows: [
          ["1", WORKBOOK_EXAMPLES[0]!.title],
          ["2", `${WORKBOOK_EXAMPLES[1]!.title}, and the ${WORKBOOK_EXAMPLES[2]!.title.replace(", 23-Jun-2020", "")}`],
          ["3", WORKBOOK_EXAMPLES[3]!.title],
          ["4", WORKBOOK_EXAMPLES[4]!.title],
          ["5", WORKBOOK_EXAMPLES[5]!.title],
          ["6", WORKBOOK_EXAMPLES[6]!.title],
        ],
      },
      ...WORKBOOK_EXAMPLES.map((example): ManualBlock => ({ kind: "example", example })),
    ],
  },

  // ================================================================== Part 5
  {
    id: "glossary",
    title: "Glossary",
    level: 2,
    part: { number: 5, title: "Reference", summary: "Every term in plain words, the questions people ask, the mistakes to avoid, and the desk's rules." },
    blocks: [
      {
        kind: "glossary",
        terms: [
          ["Annual Volatility", "The Daily Volatility on a yearly scale: daily times the square root of 365."],
          ["Bid And Offer", "The two prices of the market: the Bid is what a buyer pays, so the price the desk can sell at; the Offer is what a seller asks, so the price the desk can buy at."],
          ["Call", "An option that pays when the index ends above its strike: the rise past the strike, per unit."],
          ["Cash Part", "The part of the payoff paid in cash at maturity rather than by the options; the pots must grow to it."],
          ["Coupon", "The headline return the client gets on top of their money back when the index does well enough."],
          ["Crore", "Ten million rupees. ₹100 crore is ₹1,000,000,000."],
          ["Delta", "How much the book's value moves when the index moves one point. The desk holds futures against it."],
          ["Desk Key", "The key that lets a desk save to the shared surface and its parameters."],
          ["Discount Rate", "The rate that brings a payment at maturity back to its value today."],
          ["Dividends", "What the index's companies pay their shareholders; they lower the index's forward."],
          ["Expiry", "A date the index is read on. Each option is split equally across the expiries."],
          ["Forward", "Where the index is expected to be at an expiry once interest and dividends are counted: the level an option is priced around."],
          ["Forward Sell Rate", "The month's rate on Market Data that grows each option's forward; plus the Premium Rate Spread it gives the Premium Growth Rate."],
          ["Futures", "A contract that moves one for one with the index, with no premium."],
          ["Gamma", "How fast the delta itself changes as the index moves."],
          ["Goal Seek", "The search that finds the Inbuilt: it tries values until the pots grow to exactly the Cash Part."],
          ["Hedge Strike", "The strike of the option the desk trades on day one to balance the book's vega."],
          ["Inbuilt", "The desk's share of the client's money, as a % of the notional, set aside on day one. The app solves it so that what is left grows to exactly what the payoff needs."],
          ["Internal Rate Of Return", "The client's return as a yearly rate."],
          ["Kink", "A level where the payoff bends. Each kink needs an option, and the size of the bend is how many units."],
          ["Margin", "Cash the exchange holds while options and futures are open. It grows at the Margin Growth Rate."],
          ["Mark To Market", "What the book is worth at today's prices, and here the margin it needs as the index moves."],
          ["Maturity", "The day the product ends and the client is paid: the Valuation Date plus the Tenor."],
          ["NBFC", "A non-banking finance company: the lender that holds most of the client's money as a deposit until maturity."],
          ["Notional", "How much client money the product raises, typed in crore."],
          ["Option", "A contract that pays only if the index ends past its strike: a Put below it, a Call above it."],
          ["Option Book", "All the positions together. At maturity it pays the part of the return that depends on the index."],
          ["Participation", "How much a Spread pays per point of the index's move inside its range: 1 is one for one."],
          ["Payoff", "What the client gets at maturity for each final level of the index."],
          ["Payoff Anchor", "What fixes the payoff's height: its return at the Start Level, or on the flat top above every row."],
          ["Premium", "The price of an option. Selling options brings premium in, and it grows until maturity."],
          ["Premium Growth Rate", "The rate the premium grows at; the rate curve's linked points follow it."],
          ["Protection", "How far the index can fall before the client's return drops below its value at the Start Level."],
          ["Put", "An option that pays when the index ends below its strike: the fall past the strike, per unit."],
          ["Rate Curve", "Interest rates for each length of time, read for each option's expiry."],
          ["Reference Price", "The index level the volatility surface was marked at; its columns are % of this price."],
          ["Residual Futures", "Any rise or fall the positions leave above the top kink. It must be 0; a warning under the rows shows it when it is not."],
          ["Rho", "How much the book's value moves when interest rates rise 1%."],
          ["Slope", "A payoff row that adds a steady rise or fall across a range; also, how steep the payoff is."],
          ["Spot", "Today's level of the index: its last close."],
          ["Spread", "A payoff row that pays a set amount across a range of levels."],
          ["Start Level", "The index level that counts as 100%: the spot plus the uplift, rounded."],
          ["Step", "A payoff row that jumps by its Jump at one level: a digital."],
          ["Stress Test", "A sudden fall of the index, sized by the Shock Sigmas and Shock Days, used to set the hedge's margin."],
          ["Strike", "The level where an option starts to pay, as a % of the Start Level or in points."],
          ["Tenor", "How long the product lives, in days."],
          ["Theta", "How much the book's value changes as one day passes."],
          ["Underlying", "The index the product follows: Nifty or Sensex."],
          ["Vega", "How much the book's value moves when volatility rises one point."],
          ["Vega Hedge", "The option the desk trades on day one so the book's vega is balanced."],
          ["Volatility", "How much the index swings. More volatility makes options dearer."],
          ["Volatility Surface", "A grid of volatilities by expiry and strike; each option reads its own from it."],
          ["Width", "How many % points below its At level a Step's jump is spread across: 1% for one point."],
        ],
      },
    ],
  },
  {
    id: "questions",
    title: "Questions People Ask",
    level: 2,
    blocks: [
      {
        kind: "faq",
        items: [
          ["Why Did A Number I Typed Change By Itself?", "A value that breaks a rule is corrected to the nearest valid one when you leave the field, and a note under it says what happened, such as Lowered To The Maximum. Corrections: What A Bad Entry Becomes lists every case."],
          ["Why Is A Step Of The Inputs Page Locked?", "Each step opens once the steps before it are filled. The lock names the step to finish first."],
          ["Why Does Run Simulation Show A List Instead Of Results?", "Something is still missing, or breaks a rule across fields, such as a kink with no position. The list names each field and its fix; Checks That Stop A Run lists them all."],
          ["Why Does The Inbuilt Fall When I Raise The Coupon?", "A higher Coupon promises the client more, so the option book costs more and the pots must grow to more. Less is left for the desk."],
          ["What Moves The Inbuilt Most?", "In the default Accelerator, the Tenor and the NBFC Rate, because the deposit is the biggest pot; then the Coupon and the payoff, the costs one for one, and the margin."],
          ["Put Or Call At A Kink?", "Either: a Put and a Call bend the payoff by the same amount at their strike. A Call where the payoff wants a Put carries its own futures, so the totals do not change. The desk uses Puts by default."],
          ["What Is Residual Futures, And Why Must It Be 0?", "It is any rise or fall the positions leave above the top kink. Nothing in the book would hold it, so Run Simulation stops until a Call or a Futures position does: press Positions From Payoff, or add a Call at the top kink."],
          ["Why Do My Expiry Dates Move When I Type Them?", "Options expire on the last Tuesday of the month for Nifty and the last Thursday for Sensex, so each date moves there, and into its place after the one before."],
          ["Does The Order Of The Payoff Rows Matter?", "No. The rows add up; the arrow only moves a row so they read in order."],
          ["Where Do The Spot And The Volatility Come From?", "The spot is the last close from Yahoo. The Daily Volatility is NSE's FOVOLT file for the Valuation Date; when that file cannot be read, the same rule is run on the Yahoo closes. Each option's own volatility comes from the surface on Market Data."],
          ["Is My Work Saved?", "No: nothing is kept between visits, and a reload goes back to Default Values. Download the Excel file to keep the inputs and the results."],
          ["Who Can Change The Volatility Surface?", "Anyone can read it. Uploading or editing it, or saving the Surface Parameters, needs the Desk Key, because the surface is shared with the Unwinding and Swap desks."],
        ],
      },
    ],
  },
  {
    id: "mistakes",
    title: "Common Mistakes",
    level: 2,
    blocks: [
      {
        kind: "list",
        items: [
          "Typing a Step's Jump as the level it falls to: the Jump is the move, such as 24% for a drop from 0% to −24%.",
          "Typing the Width in rupee points: the Width is in % points of the start level, 1% for one point.",
          "Typing a Participation or a Slope as a multiple: they are %, so one for one is 100%, not 1.",
          "Two Spreads From Coupon: only one Spread can take the Coupon's rest.",
          "A Coupon the rows cannot pay: it is raised or lowered to what the payoff pays, with a note.",
          "A payoff that keeps rising with no Call or Futures above it: add a Call at the top kink or press Positions From Payoff.",
          "Two automatic Puts, or two automatic Calls, at one strike: merge them.",
          "A Slope's To left at 85% when the slope should run without limit: clear To for No Limit.",
          "Expecting the order of the rows to matter: it does not; the rows add up.",
          "Typing the Notional in rupees: it is in crore, so ₹100 crore is 100.",
        ],
      },
    ],
  },
  {
    id: "replicable",
    title: "What Can And Cannot Be Replicated",
    level: 2,
    blocks: [
      { kind: "p", text: "Can: any payoff of the index's level at maturity, or the average of such payoffs over the observation expiries, on one underlying, Nifty or Sensex: calls, puts, spreads, ranges, digitals, ladders, barriers observed only at maturity, twin wins, bonus certificates, reverse convertibles, airbags, leveraged or partial protection, capped or uncapped, with any number of kinks and jumps of either sign." },
      {
        kind: "table",
        head: ["Cannot Be Replicated", "Why", "Nearest Replicable Approximation"],
        rows: [
          ["Autocall, early redemption", "Pays at an earlier date, depending on the path", "None exact; price each call date as a digital at that expiry in its own product"],
          ["Knock-in or knock-out barrier watched every day", "Depends on every close, not the final one", "The same barrier observed only at maturity, as a Step"],
          ["Lookback", "Pays on the highest or lowest level reached", "None exact; averaging over many expiries softens the path"],
          ["Cliquet, ratchet", "Locks in gains period by period", "None exact"],
          ["Worst-of, best-of, baskets", "Needs more than one underlying", "None here: one index only"],
          ["Memory coupons", "A missed coupon is paid later, depending on the path", "Coupons at maturity only, as Steps"],
          ["Range accrual", "Accrues per day inside a range", "A range at maturity, as two Steps, or averaged over the expiries"],
        ],
      },
    ],
  },
  {
    id: "corrections",
    title: "Corrections: What A Bad Entry Becomes",
    level: 2,
    blocks: [
      { kind: "p", text: "A value that breaks a rule is corrected when you leave the field, to the nearest valid value, with a note under the field until it is edited again. No popup opens. Run Simulation corrects whatever is still broken across fields, then runs. An empty field is never filled." },
      {
        kind: "table",
        head: ["Entry", "Becomes", "Note, For Example"],
        rows: [
          ["Below zero on a field that must be positive", "Its absolute value", "Made Positive, 76,835.78"],
          ["A decimal in a whole number field", "Rounded", "Rounded To A Whole Number, 1,940"],
          ["A Hedge Strike off its 100 steps", "The nearest 100", "Rounded To The Nearest 100, 77,400"],
          ["Above the maximum", "The maximum", "Lowered To The Maximum, 100.000%"],
          ["Below the minimum, where the minimum is allowed", "The minimum", "Raised To The Minimum, 0.000%"],
          ["Zero on a positive-only field", "Its Default Values value", "Set To The Default, 100.000%"],
          ["A Valuation Date after today", "Today", "Moved To Today, 28-Oct-2026"],
          ["An expiry off its month's last expiry weekday, or out of order", "The nearest valid expiry", "Moved After Expiry 1, 25-Apr-2030"],
          ["A Tenor short of the last expiry", "The days to it", "Raised To Reach Expiry 6, 1,737"],
          ["A row's To at or below its From", "One point above the From", "Raised Above Lower, 128.000%"],
          ["A Step's Width past its At level", "One point below the At level", "Lowered Below The Level, 84.00%"],
          ["A row under one rupee point wide", "One point wide", "Widened To One Point, 100.0094%"],
          ["A Coupon the rows cannot pay", "What the payoff pays, or just above what the other rows pay", "Set To What The Payoff Pays, 82.000%"],
          ["A Buy Or Sell against the payoff", "The side the payoff needs", "Set To Sell, The Payoff Needs It"],
        ],
      },
      { kind: "callout", tone: "watch", blocks: [{ kind: "p", text: "Not corrected: text that is no number or no date goes back to its last value with a popup; an empty required field, a kink with no position, two automatic positions of one type at one strike, an unbounded payoff with no Call or Futures, and two Spreads From Coupon are listed by Run Simulation with their fix." }] },
    ],
  },
  {
    id: "checks",
    title: "Checks That Stop A Run",
    level: 2,
    blocks: [
      {
        kind: "table",
        head: ["Code", "Rule", "Fix"],
        rows: [
          ["positions-empty-payoff-empty", "Neither rows nor positions", "Add a row and press Positions From Payoff, or add a position with its quantity typed"],
          ["payoff-leg-missing", "A kink with no position", "Add the position it names, or press Positions From Payoff"],
          ["leg-duplicate", "Two automatic positions of one type at one strike", "Merge them"],
          ["payoff-unbounded", "A top slope with no Call or Futures above it", "Add a Call at the top kink or a Futures position"],
          ["row-participation-derived", "Two Spreads From Coupon, or one with no Coupon", "Type one participation, or the Coupon"],
          ["leg-count, row-count", "More than 100 positions or rows", "Remove some"],
          ["leg-zero, a warning", "A position at no kink, priced at 0", "Remove it, or type its quantity"],
          ["payoff-book-gap, a warning", "Typed quantities move the book off the payoff", "Turn the Override off, or match the rows"],
          ["loss-cap, a warning", "The payoff passes −100% before a 90% fall", "Floor the payoff with a Slope, or accept it"],
        ],
      },
    ],
  },
  {
    id: "desk-rules",
    title: "Desk Rules And The Reference Products",
    level: 2,
    blocks: [
      {
        kind: "table",
        head: ["Rule", "Default", "In The Reference Products"],
        rows: [
          ["Forward Growth Rule", "Valuation month Fwd Sell rate", "Per expiry as Day 1 O26 in references 1, 2, 5 and 6; each expiry's rate as it is in 3 and 4"],
          ["Rate Cap While Selling Forward", "Last curve point", "Buying cap + 0.5% in all six"],
          ["Margin Rule", "The Mark To Market tab's 0% row", "Delta × Spot × Rate in 1 and 2; Fixed % Of Notional in 3 and 4; As A Cost in 5 and 6"],
          ["Start Level", "Round up to 100", "Round down to 100, then add 100 points"],
          ["Rupee Strikes", "Whole points", "Unrounded in reference 5"],
        ],
      },
      { kind: "p", text: "Three agreed decisions, each a named test. The Nifty Ranger is priced exactly as its rows say: the Slope of −1 from 145% takes the 72% Coupon to 0 near 217% and the client loses principal above it, to −83% from 300%. The Range Bound Magnifier below −80% follows its option book, −55% at −100%; its Product Description formula rises again there, an artefact of the original. The Portfolio Insurance Product grows its premium at the Premium Growth Rate; the NBFC rate its original used there is a typo." },
    ],
  },
];
