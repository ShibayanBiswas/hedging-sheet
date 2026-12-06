import { CACHE_TAGS, cachedRead, expireTags, SHARED_SURFACE_REVALIDATE_SECONDS } from "@/lib/cache";
import { withTransaction } from "@/lib/db/client";
import { readParamsOnOrBefore, replaceParams } from "@/lib/db/pricing-params";
import { pricingParamsSchema, volSurfaceSchema } from "@/lib/db/schemas";
import { readUnwindingSurface, sharedGrid, writeUnwindingSurface, type SharedGrid } from "@/lib/db/unwinding-surface";
import { readSurfaceOnOrBefore, replaceSurface } from "@/lib/db/vol-surfaces";
import { istTodayYmd } from "@/lib/engine/dates";
import { normalizePricingParams, seedPricingParams } from "@/lib/engine/defaults";
import type { PricingParamPoint, PricingParams, VolSurface } from "@/lib/engine/types";
import {
  DEFAULT_FWD_SELL_RATE,
  isReferencePrice,
  labelSurfaceForDeskMonth,
  normalizeVolSurface,
  pricingRowForMonth,
  SEED_SURFACE,
  storedSurface,
} from "@/lib/engine/vol-surface";
import { fetchIndexAtDate } from "@/lib/market-data";

/** shared: the grid is the Unwinding Calculator's active surface. database: this desk's own month document. */
export type DatasetSource = "shared" | "database" | "runtime" | "seed";

/** Same-instance copy of the last save when the database is unreachable. */
let runtimeSurface: VolSurface | null = null;
let runtimeParams: PricingParams | null = null;

export function deskMonthKey(today = istTodayYmd()): string {
  return today.slice(0, 7);
}

const cachedSurface = cachedRead((monthKey: string) => readSurfaceOnOrBefore(monthKey), ["surface-on-or-before"], [CACHE_TAGS.surface]);
const cachedParams = cachedRead((monthKey: string) => readParamsOnOrBefore(monthKey), ["params-on-or-before"], [CACHE_TAGS.surface]);
const cachedUnwinding = cachedRead((monthKey: string) => readUnwindingSurface(monthKey), ["unwinding-surface"], [CACHE_TAGS.surface], SHARED_SURFACE_REVALIDATE_SECONDS);

const anchorCache = new Map<string, { nifty: number | null; sensex: number | null }>();

/** Yahoo Nifty and Sensex closes on or before the 1st of a month: that month's 100 percent anchors. */
async function monthAnchors(monthKey: string): Promise<{ nifty: number | null; sensex: number | null }> {
  const cached = anchorCache.get(monthKey);
  if (cached) return cached;
  const levels = await fetchIndexAtDate(`${monthKey}-01`);
  const anchors = { nifty: levels.niftyLevel, sensex: levels.sensexLevel };
  if (anchors.nifty != null && anchors.sensex != null && `${monthKey}-01` < istTodayYmd()) anchorCache.set(monthKey, anchors);
  return anchors;
}

/**
 * The Reference Nifty and Sensex Prices are the ones the desk marked the surface at, stored with it from its file or the
 * Surface Parameters editor. Only for an index the surface carries no price for, the Yahoo close on or before the 1st of
 * the surface's own month (gridMonth) is shown and priced: never stored. A carried surface keeps its own month's prices.
 */
export async function withYahooFallback(surface: VolSurface, gridMonth: string = surface.monthKey): Promise<VolSurface> {
  const stored = storedSurface(surface);
  if (isReferencePrice(stored.referenceUnderlyingPrice) && isReferencePrice(stored.referenceSensexPrice)) return stored;
  const anchors = await monthAnchors(gridMonth);
  const yahooReferencePrices = {
    ...(!isReferencePrice(stored.referenceUnderlyingPrice) && isReferencePrice(anchors.nifty) ? { Nifty: anchors.nifty } : {}),
    ...(!isReferencePrice(stored.referenceSensexPrice) && isReferencePrice(anchors.sensex) ? { Sensex: anchors.sensex } : {}),
  };
  return Object.keys(yahooReferencePrices).length ? { ...stored, yahooReferencePrices } : stored;
}

/** Show the current month; carry the previous grid, with its own reference prices, when there is no upload. */
const carryToDeskMonth = (surface: VolSurface) => labelSurfaceForDeskMonth(surface, deskMonthKey());

/** The grid as content: a field stored as null and one left out are the same price, so neither alone starts a write. */
const gridKey = (s: SharedGrid) => JSON.stringify(sharedGrid(s), (_key, value: unknown) => (value === null ? undefined : value));

/**
 * The shared grid as this desk's month document would hold it, carried to the desk month with this desk's Pricing Params grid:
 * null when that document already holds it. Written by a save, never by a read.
 */
async function sharedGridToMirror(): Promise<{ surface: VolSurface; from: string } | null> {
  const month = deskMonthKey();
  const [own, shared] = await Promise.all([readSurfaceOnOrBefore(month), readUnwindingSurface(month)]);
  if (!shared) return null;
  const pricingParams = (own ?? runtimeSurface ?? SEED_SURFACE).pricingParams;
  const surface = carryToDeskMonth(normalizeVolSurface({ ...shared, pricingParams }));
  if (own && own.monthKey === surface.monthKey && gridKey(normalizeVolSurface(own)) === gridKey(surface)) return null;
  return { surface, from: shared.monthKey };
}

/**
 * The grid is the Unwinding Calculator's active surface; the Pricing Params grid, with its bump, margins and
 * forward sell rates, is this desk's own. Without a shared surface the desk's own month document is used.
 * gridMonth is the month the grid was marked in: earlier than the surface's month when it is carried.
 */
export async function loadActiveSurface(): Promise<{ surface: VolSurface; source: DatasetSource; gridMonth: string }> {
  const month = deskMonthKey();
  let own: VolSurface | null = null;
  try {
    own = await cachedSurface(month);
  } catch (err) {
    console.error("[load] vol surface:", err instanceof Error ? err.message : "read failed");
  }
  let shared: SharedGrid | null = null;
  try {
    shared = await cachedUnwinding(month);
  } catch (err) {
    console.error("[load] shared surface:", err instanceof Error ? err.message : "read failed");
  }
  const present = async (surface: VolSurface, source: DatasetSource) => {
    const gridMonth = surface.monthKey;
    return { surface: await withYahooFallback(carryToDeskMonth(surface), gridMonth), source, gridMonth };
  };
  // A read writes nothing: the shared grid is priced as it is, and a save keeps this desk's month document on it.
  if (shared) {
    const pricingParams = (own ?? runtimeSurface ?? SEED_SURFACE).pricingParams;
    return present(normalizeVolSurface({ ...shared, pricingParams }), "shared");
  }
  if (own) return present(normalizeVolSurface(own), "database");
  if (runtimeSurface) return present(runtimeSurface, "runtime");
  return present(normalizeVolSurface(SEED_SURFACE), "seed");
}

/** Surface parameters are saved per month; the latest month on or before today is active. */
export async function loadActiveParams(): Promise<{ params: PricingParams; source: DatasetSource; monthKey: string | null }> {
  try {
    const stored = await cachedParams(deskMonthKey());
    if (stored) return { params: normalizePricingParams(stored.params), source: "database", monthKey: stored.monthKey };
  } catch (err) {
    console.error("[load] pricing params:", err instanceof Error ? err.message : "read failed");
  }
  if (runtimeParams) return { params: runtimeParams, source: "runtime", monthKey: null };
  return { params: seedPricingParams(), source: "seed", monthKey: null };
}

/**
 * One month's surface parameters and Pricing Params grid for the editor: that month's documents, or the latest
 * earlier ones a new month starts from. The active ones when the database cannot be read.
 */
export async function loadMonthParams(monthKey: string): Promise<{ params: PricingParams; pricingParams: PricingParamPoint[]; storedMonth: string | null }> {
  try {
    const [stored, surface] = await Promise.all([readParamsOnOrBefore(monthKey), readSurfaceOnOrBefore(monthKey)]);
    if (stored || surface) {
      return {
        params: stored ? normalizePricingParams(stored.params) : (await loadActiveParams()).params,
        pricingParams: surface ? normalizeVolSurface(surface).pricingParams : (await loadActiveSurface()).surface.pricingParams,
        storedMonth: stored?.monthKey ?? null,
      };
    }
  } catch (err) {
    console.error("[load] month params:", err instanceof Error ? err.message : "read failed");
  }
  const [{ params }, { surface }] = await Promise.all([loadActiveParams(), loadActiveSurface()]);
  return { params, pricingParams: surface.pricingParams, storedMonth: null };
}

export class ReferenceDataError extends Error {
  constructor(readonly issues: string[]) {
    super(issues[0] ?? "The data is not valid.");
  }
}

/** The Unwinding Calculator's one point Pricing Params for a month: this desk's row of that month. */
function unwindingMonthPoint(surface: VolSurface): PricingParamPoint {
  const [y, m] = surface.monthKey.split("-").map(Number) as [number, number];
  const row = pricingRowForMonth(surface.pricingParams, `${surface.monthKey}-01`);
  return { date: new Date(Date.UTC(y, m, 0)).toISOString(), volBump: row?.volBump ?? 0, fwdSellRate: row?.fwdSellRate ?? DEFAULT_FWD_SELL_RATE };
}

/**
 * Saves a surface, surface parameters or both in one transaction, after checking the whole of each,
 * then expires the surface cache. Returns false when there is no database: the save then lasts for this instance only.
 * With shareGrid, an uploaded or edited grid also becomes the Unwinding Calculator's active surface, in the same transaction.
 */
export async function saveReferenceData(
  change: { surface?: VolSurface; params?: { values: PricingParams; monthKey: string }; shareGrid?: boolean },
  source: string,
): Promise<boolean> {
  // The raw data is checked first: normalizing would quietly fill a missing row with zeros.
  const check = (surface: VolSurface | null, params: PricingParams | null) => {
    const issues = [
      ...(surface ? volSurfaceSchema.safeParse(surface).error?.issues ?? [] : []),
      ...(params ? pricingParamsSchema.safeParse(params).error?.issues ?? [] : []),
    ].map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
    if (issues.length) throw new ReferenceDataError(issues.slice(0, 8));
  };
  // The Yahoo prices a surface is shown with are never stored as its own.
  const raw = change.surface ? storedSurface(change.surface) : null;
  check(raw, change.params?.values ?? null);
  const surface = raw ? normalizeVolSurface(raw) : null;
  const params = change.params ? normalizePricingParams(change.params.values) : null;
  check(surface, params);

  // A save with no grid of its own also brings this desk's month document onto the shared grid it prices on: the mirror a read
  // used to write. It holds what is stored: the surface's own reference prices, never the Yahoo ones it is shown with.
  const mirror = surface ? null : await sharedGridToMirror().catch(() => null);
  const written = await withTransaction(async (db, session, unwinding) => {
    if (surface) await replaceSurface(db, session, surface, source);
    if (mirror) await replaceSurface(db, session, mirror.surface, `unwinding ${mirror.from}`);
    if (surface && change.shareGrid) await writeUnwindingSurface(unwinding, session, surface, `hedging sheet ${source}`, unwindingMonthPoint(surface));
    if (params) await replaceParams(db, session, params, change.params!.monthKey, source);
    return true;
  });
  if (surface) runtimeSurface = surface;
  if (params) runtimeParams = params;
  expireTags([CACHE_TAGS.surface], ["/"]);
  return written === true;
}
