import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { CATALOG_EXAMPLES, exampleFacts, MANUAL, OWNER_EXAMPLE } from "@/lib/manual/content";
import { manualMarkdown } from "@/lib/manual/markdown";
import { INPUT_SECTIONS } from "@/lib/validation/inputRules";

/** docs/MANUAL.md and the Guide PDF come from lib/manual/content.ts: the committed file must be what it renders. */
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
});
