import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { payoffChart } from "@/lib/manual/chart";
import {
  CATALOG_EXAMPLES,
  exampleFacts,
  FIELD_HELP,
  GROUP_HELP,
  HELP_LABELS,
  MANUAL,
  MANUAL_SUBTITLE,
  MANUAL_TITLE,
  MONEY_PICTURE,
  OWNER_EXAMPLE,
  STORIES,
  storyFacts,
  WORKBOOK_EXAMPLES,
  type HelpKey,
  type ManualBlock,
} from "@/lib/manual/content";
import { GROUP_FIELDS, MARKET_FIELDS } from "@/lib/manual/field-help";
import { fieldMarkdown, manualMarkdown } from "@/lib/manual/markdown";
import { copyViolations } from "@/lib/format/copy-rules";
import { titleCaseViolations } from "@/lib/format/title-case";
import { helpRange, INPUT_SECTIONS } from "@/lib/validation/inputRules";

const KEYS = Object.keys(FIELD_HELP) as HelpKey[];

/** Every block, callouts opened up. */
const blocks = (list: ManualBlock[]): ManualBlock[] => list.flatMap((b) => (b.kind === "callout" ? [b, ...blocks(b.blocks)] : [b]));
const allBlocks = MANUAL.flatMap((s) => blocks(s.blocks));

/** Every heading, name and label the Guide shows, and every sentence, cell and generated line: what the copy rules judge. */
function guideCopy(): { labels: string[]; prose: string[] } {
  const labels: string[] = [MANUAL_TITLE, MANUAL_SUBTITLE, ...Object.values(HELP_LABELS)];
  const prose: string[] = [];
  for (const s of MANUAL) {
    labels.push(s.title);
    if (s.part) {
      labels.push(s.part.title);
      prose.push(s.part.summary);
    }
  }
  for (const h of Object.values(FIELD_HELP)) {
    labels.push(h.title);
    prose.push(...Object.entries(h).filter(([k]) => k !== "title").map(([, v]) => v as string));
  }
  for (const g of Object.values(GROUP_HELP)) {
    labels.push(g.title);
    prose.push(...g.summary);
  }
  /** Pairs of a name and its words: the first is a label, the second prose. */
  const pairs = (list: Array<[string, string]>) => {
    labels.push(...list.map(([l]) => l));
    prose.push(...list.map(([, p]) => p));
  };
  for (const b of allBlocks) {
    if (b.kind === "p") prose.push(b.text);
    if (b.kind === "list") prose.push(...b.items);
    if (b.kind === "steps") pairs(b.items);
    if (b.kind === "table") {
      labels.push(...b.head);
      prose.push(...b.rows.flat());
    }
    if (b.kind === "callout" && b.title) labels.push(b.title);
    if (b.kind === "glossary") pairs(b.terms);
    if (b.kind === "faq") pairs(b.items);
    if (b.kind === "story") prose.push(...Object.values(storyFacts(b.story)));
    if (b.kind === "example" || b.kind === "story") {
      const ex = b.kind === "example" ? b.example : b.story.example;
      const f = exampleFacts(ex);
      labels.push(ex.title);
      prose.push(ex.summary, ...f.rows, f.anchor, ...f.kinks, ...f.positions);
    }
  }
  for (const p of [...MONEY_PICTURE.dayOne, MONEY_PICTURE.premium, MONEY_PICTURE.maturity, ...MONEY_PICTURE.maturity.parts]) labels.push(p.label);
  return { labels, prose };
}

/** docs/MANUAL.md, the Guide page and the Guide PDF come from lib/manual/content.ts: the committed file must be what it renders. */
describe("the manual", () => {
  it("docs/MANUAL.md is lib/manual/content.ts rendered: run npm run docs:manual after an edit", () => {
    expect(fs.readFileSync("docs/MANUAL.md", "utf8").replace(/\r\n/g, "\n")).toBe(manualMarkdown());
  });

  it("documents the eight input groups in the order of the Inputs page", () => {
    const titles = MANUAL.map((s) => s.title);
    const at = INPUT_SECTIONS.map((name, i) => titles.indexOf(`${i + 1} ${name}`));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const t of ["From Payoff Rows To Option Positions", "Entering Option Positions Directly", "How To Replicate Any Option Structure", "Common Mistakes", "What Can And Cannot Be Replicated", "Market Data"]) expect(titles).toContain(t);
  });

  it("opens for a newcomer, keeps the desk detail in its boxes, and ends with a glossary and the questions people ask", () => {
    const titles = MANUAL.map((s) => s.title);
    expect(titles.slice(0, 4)).toEqual(["How To Use This Guide", "What Is A Structured Product?", "What Does This Sheet Do?", "Your First Product In 5 Steps"]);
    for (const t of ["Glossary", "Questions People Ask", "Worked Examples: Stories From The Desk"]) expect(titles).toContain(t);
    expect(MANUAL.filter((s) => s.part).map((s) => s.part!.number)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(MANUAL.map((s) => s.id)).size).toBe(MANUAL.length);
    const tones = new Set(allBlocks.flatMap((b) => (b.kind === "callout" ? [b.tone] : [])));
    expect([...tones].sort()).toEqual(["desk", "example", "tip", "watch"]);
    const glossary = allBlocks.find((b) => b.kind === "glossary");
    const terms = glossary?.kind === "glossary" ? glossary.terms.map(([t]) => t) : [];
    for (const t of ["Inbuilt", "Premium", "Strike", "Expiry", "Spread", "Participation", "Margin", "Vega", "Delta"]) expect(terms).toContain(t);
    expect([...terms].sort((a, b) => a.localeCompare(b))).toEqual(terms);
  });

  it("works the owner's example out as the Payoff Terms panel shows it", () => {
    expect(exampleFacts(OWNER_EXAMPLE).kinks).toEqual(["137% Sell 10.05", "127% Buy 9.05", "125% Buy 1", "85% Sell 25.6", "84% Buy 24", "70% Buy 1"]);
  });

  it("gives every catalog example a position at each kink and a finite payoff", () => {
    for (const ex of CATALOG_EXAMPLES) {
      const f = exampleFacts(ex);
      expect(f.positions.length, ex.title).toBeGreaterThan(0);
      expect(f.curve.every(([, r]) => Number.isFinite(r)), ex.title).toBe(true);
    }
  });

  it("tells every story from the app's own numbers", () => {
    expect(STORIES.length).toBeGreaterThanOrEqual(4);
    const airbag = storyFacts(STORIES.find((s) => s.example.title === "Airbag")!);
    expect(airbag.result).toContain("At 40%, -50%");
    expect(airbag.result).toContain("At 150%, 50%");
    expect(storyFacts(STORIES[0]!).builds).toBe("2 kinks, so Positions From Payoff makes: Put At 130%: Sell 1 · Put At 100%: Buy 1.");
  });

  it("follows the desk's copy rules everywhere, as the Guide page shows it: no brackets, words spelled out, Title Case names", () => {
    const { labels, prose } = guideCopy();
    expect(labels.length).toBeGreaterThan(250);
    const found = [
      ...labels.flatMap((t) => [...titleCaseViolations(t).map((w) => `"${t}" needs a capital on ${w}`), ...copyViolations(t, "label").map((v) => `"${t}" ${v}`)]),
      ...prose.flatMap((t) => copyViolations(t, "prose").map((v) => `"${t.slice(0, 90)}" ${v}`)),
    ];
    expect(found).toEqual([]);
  });

  it("the money picture adds up: ₹100 on day one, and the pots grow to what the default Accelerator pays", () => {
    expect(MONEY_PICTURE.dayOne.reduce((a, p) => a + p.value, 0)).toBeCloseTo(100, 6);
    expect(MONEY_PICTURE.maturity.parts.reduce((a, p) => a + p.value, 0)).toBeCloseTo(MONEY_PICTURE.maturity.value, 6);
    expect(MONEY_PICTURE.maturity.value).toBe(100 * (1 + OWNER_EXAMPLE.coupon!));
  });

  it("draws each chart inside its box, every kink numbered from the left", () => {
    for (const ex of [OWNER_EXAMPLE, ...CATALOG_EXAMPLES, ...WORKBOOK_EXAMPLES]) {
      const f = exampleFacts(ex);
      const g = payoffChart(f.curve, { width: 300, height: 150, kinks: f.kinkPoints.map((k) => ({ level: k.level, label: "" })) });
      const xs = g.line.split(" ").map((p) => Number(p.split(",")[0]));
      const ys = g.line.split(" ").map((p) => Number(p.split(",")[1]));
      expect(Math.min(...xs), ex.title).toBeGreaterThanOrEqual(g.plot.left - 0.1);
      expect(Math.max(...xs), ex.title).toBeLessThanOrEqual(g.plot.right + 0.1);
      expect(Math.min(...ys), ex.title).toBeGreaterThanOrEqual(g.plot.top - 0.1);
      expect(Math.max(...ys), ex.title).toBeLessThanOrEqual(g.plot.bottom + 0.1);
      expect(g.markers.map((m) => m.n)).toEqual(g.markers.map((_, i) => i + 1));
      g.markers.slice(1).forEach((m, i) => expect(m.badgeX, ex.title).toBeGreaterThan(g.markers[i]!.badgeX));
    }
  });
});

/**
 * The "i" popovers on the Inputs page and Market Data show lib/manual/field-help.ts as it is; the Guide prints the same entries
 * field by field. Together with the test above, the popovers, docs/MANUAL.md, the Guide page and the PDF cannot drift apart.
 */
describe("the popovers' help is the Guide's", () => {
  const markdown = manualMarkdown();
  const fieldBlocks = allBlocks.flatMap((b) => (b.kind === "fields" ? b.keys : []));
  const pages = ["components/inputs/input-sections.tsx", "app/market-data/page.tsx"].map((f) => fs.readFileSync(f, "utf8")).join("\n");

  it("prints every field's help once in the Guide, in the order of its step, and in docs/MANUAL.md word for word", () => {
    expect([...fieldBlocks].sort()).toEqual([...KEYS].sort());
    for (let step = 1; step <= 8; step++) {
      const section = MANUAL.find((s) => s.id === `step-${step}`)!;
      expect(section.title).toBe(`${step} ${INPUT_SECTIONS[step - 1]}`);
      expect(section.blocks).toContainEqual({ kind: "group", step });
      expect(section.blocks).toContainEqual({ kind: "fields", keys: GROUP_FIELDS[step] });
    }
    expect(MANUAL.find((s) => s.id === "market-data")!.blocks).toContainEqual({ kind: "fields", keys: MARKET_FIELDS });
    for (const k of KEYS) {
      expect(markdown, k).toContain(fieldMarkdown(k));
      const h = FIELD_HELP[k] as Record<string, string | undefined>;
      for (const [part, label] of Object.entries(HELP_LABELS)) if (h[part]) expect(markdown, `${k} ${part}`).toContain(`- **${label}:** ${h[part]}`);
    }
    for (const g of Object.values(GROUP_HELP)) expect(markdown).toContain(g.summary.join(" "));
  });

  it("gives every help entry its parts: what it is, an example, a typical value, the limits and what moves", () => {
    for (const k of KEYS) {
      const h = FIELD_HELP[k];
      for (const part of ["title", "what", "example", "typical", "limits", "effect"] as const) expect(h[part].trim(), `${k} ${part}`).not.toBe("");
    }
    expect(Object.keys(GROUP_HELP).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    Object.values(GROUP_HELP).forEach((g, i) => {
      expect(g.title).toBe(INPUT_SECTIONS[i]);
      expect(g.summary).toHaveLength(2);
    });
  });

  it("states each number field's limits from the very rule it is checked with", () => {
    const rules: Array<[HelpKey, string]> = [
      ["spot", helpRange("spot")],
      ["hedgeStrike", helpRange("hedgeStrike")],
      ["notionalCr", helpRange("notionalCr")],
      ["tenorDays", helpRange("tenorDays")],
      ["nbfcRate", helpRange("nbfcRate")],
      ["dailyVol", helpRange("dailyVol")],
      ["annualVol", helpRange("annualVol")],
      ["stressDays", helpRange("stressDays")],
      ["quantity", helpRange("quantity")],
      ["anchorValue", helpRange("anchor")],
      ["amount", helpRange("rate")],
    ];
    for (const [k, range] of rules) expect(FIELD_HELP[k].limits, k).toContain(range);
    expect(helpRange("hedgeStrike")).toBe("Above 0 To 1,000,000, In Steps Of 100");
    expect(helpRange("tenorDays")).toBe("From 1 To 7,300, Whole Numbers Only");
    expect(helpRange("annualVol")).toBe("Above 0% To 191.05%");
    expect(helpRange("rate")).toBe("From -10,000% To 10,000%");
    expect(() => helpRange("productName")).toThrow();
  });

  it("puts an i on every field of the Inputs page and on the Reference Prices, and every help entry is used there", () => {
    // Each field row names its help; the two tables name theirs per column; a group's comes from its step.
    const rows = pages.match(/<FieldRow\b[^>]*>/g) ?? [];
    expect(rows.length).toBeGreaterThan(25);
    for (const r of rows) expect(r, r.slice(0, 80)).toMatch(/\binfo=/);
    expect(pages).toContain("<InfoPopover step={step}");
    for (const k of KEYS) expect(pages, k).toMatch(new RegExp(`["'\`]${k}["'\`]`));
  });
});
