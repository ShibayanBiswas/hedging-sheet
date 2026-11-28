import { seedMarketData } from "@/lib/engine/defaults";
import { computeHedgingSheet } from "@/lib/engine/hedging-sheet";
import type { HedgeInputs, HedgingResult, MarketData, PricingInputs } from "@/lib/engine/types";
import { isPriceable, toDraft, type DeskInputs } from "@/lib/inputs/draft";

import { fixtureInputs } from "./fixture";

/** The fixture product as the Inputs page holds it: payoff rows and positions, every type in. */
export function fixtureDraft(overrides: Partial<HedgeInputs> = {}): DeskInputs & PricingInputs {
  const d = toDraft(fixtureInputs(overrides));
  if (!isPriceable(d)) throw new Error("The fixture draft has a blank underlying or position type.");
  return d;
}

/** The fixture product priced as Run prices it, so the downloads read the run's inputs as the Inputs page holds them. */
export function pricedDraft(overrides: Partial<HedgeInputs> = {}, market: MarketData = seedMarketData()): HedgingResult {
  const r = computeHedgingSheet(fixtureDraft(overrides), market);
  if (!r.ok) throw new Error(r.errors.map((e) => e.message).join("; "));
  return r;
}
