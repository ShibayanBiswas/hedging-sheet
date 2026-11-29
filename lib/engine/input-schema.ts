import { z } from "zod";

import type { PricingInputs, ValidationIssue } from "@/lib/engine/types";

const finite = (label: string) => z.number({ error: `${label} must be a number.` }).refine(Number.isFinite, `${label} must be a number.`);
const rate = (label: string) => finite(label).min(-0.5, `${label} looks too low.`).max(1, `${label} looks too high.`);
/** A number the engine's own rules check, with a popup code: it may be blank (NaN) here. */
const loose = z.union([z.number(), z.nan()]);

/** Types and ranges only. Business rules, with popup codes, live in the schedule and structure checks. */
const coreSchema = z.object({
  underlying: z.enum(["Nifty", "Sensex"]),
  valuationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the Valuation Date as a calendar date."),
  // NaN until the live close arrives; the positive check names it.
  spot: loose,
  startLevelUplift: finite("Start Level Uplift").min(0).max(0.2),
  startLevelRounding: finite("Start Level Rounding").positive(),
  startLevelDirection: z.enum(["up", "down"]).optional(),
  startLevelOffset: loose.optional(),
  startLevelOffsetBefore: z.boolean().optional(),
  nbfcRate: rate("NBFC Rate"),
  premiumRate: rate("Premium Growth Rate"),
  marginGrowthRate: rate("Margin Growth Rate"),
  coupon: loose,
  tenorDays: loose,
  expiryCount: z.number().int(),
  expiryDates: z.array(z.string()),
  hedgeExpiryIndex: z.number().int().min(0).nullable(),
  notionalCr: loose,
  transactionCost: rate("Transaction Cost"),
  issuanceCost: rate("Issuance Cost"),
  marginCost: rate("Margin Cost"),
  marginRule: z.enum(["mtmZeroRow", "deltaNotional", "fixedShare", "asCost"]).optional(),
  // Read only under the rule that uses them, which checks them with a popup code; blank under any other rule.
  marginRate: loose.optional(),
  marginFundingRate: loose.optional(),
  marginOutstandingRatio: loose.optional(),
  forwardGrowthRule: z.enum(["valuationMonth", "perExpiry", "expiryRate"]).optional(),
  rateCapRule: z.enum(["lastCurvePoint", "buyingCapPlus"]).optional(),
  roundRupeeStrikes: z.boolean().optional(),
  productName: z.string().max(120).optional(),
  dailyVol: loose,
  dailyVolSource: z.enum(["calculated", "overridden", "fallback"]),
  exposureMargin: rate("Exposure Margin"),
  futuresMargin: rate("Futures Margin"),
  hedgeStrike: loose,
  hedgeStrikeAuto: z.boolean(),
  exchangeForwardRate: rate("Exchange Forward Rate"),
  exchangeDiscountRate: rate("Exchange Discount Rate"),
  stressedForwardRate: rate("Stressed Forward Rate"),
  stressedDiscountRate: rate("Stressed Discount Rate"),
  stressSigmas: finite("Shock Sigmas").min(0),
  stressDays: finite("Shock Days").min(0),
  stressVolMultiplier: finite("Volatility Multiplier").positive(),
  referencePriceOverrides: z.object({ Nifty: finite("Reference Nifty Price").positive().optional(), Sensex: finite("Reference Sensex Price").positive().optional() }).optional(),
  legVolOverrides: z.record(z.string(), z.number()),
  hedgeVolOverride: z.number().nullable(),
  bookMode: z.enum(["product", "custom"]).optional(),
});

/** The older strike fields, every one present: a strike without a type is a put; a side without one is checked by the engine. */
const legacySchema = coreSchema.extend({
  decay: loose,
  strikePercents: z.array(loose),
  participations: z.array(z.union([z.number(), z.nan(), z.null()])),
  floorUnits: finite("Decay Reduction Below Floor"),
  strikeOptionTypes: z.array(z.enum(["P", "C"])),
  strikeSides: z.array(z.enum(["B", "S"])),
});

/** The older Custom Option Book: only its legs are read, so the strike fields may be blank or absent. */
const customSchema = coreSchema.extend({
  customLegs: z.array(
    z.object({
      percent: loose,
      optionType: z.enum(["P", "C", ""]),
      side: z.enum(["B", "S", ""]),
      quantity: loose,
    }),
  ),
});

/** Payoff Terms and Option Positions. The rules across them, with popup codes, live in validateStructure. */
const payoffSchema = coreSchema.extend({
  payoffRows: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("spread"), lower: loose, upper: loose, participation: z.union([z.number(), z.nan(), z.null()]) }),
        z.object({ kind: z.literal("slope"), lower: loose, upper: z.union([z.number(), z.nan(), z.null()]), slope: loose }),
        z.object({ kind: z.literal("step"), level: loose, band: loose, size: loose }),
      ]),
    )
    .optional(),
  payoffAnchor: z.object({ kind: z.enum(["start", "plateau"]), value: loose }).optional(),
  positions: z
    .array(
      z.object({
        percent: loose,
        type: z.enum(["P", "C", "F", ""]),
        side: z.enum(["B", "S", ""]),
        quantity: z.union([z.number(), z.nan(), z.null()]),
        bidOffer: z.enum(["B", "O"]).optional(),
      }),
    )
    .optional(),
});

export function checkInputShape(inputs: PricingInputs): ValidationIssue[] {
  const schema = inputs.payoffRows || inputs.positions ? payoffSchema : inputs.bookMode === "custom" ? customSchema : legacySchema;
  const parsed = schema.safeParse(inputs);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message, code: "shape" }));
}
