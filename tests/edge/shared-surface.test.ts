import { readFileSync } from "node:fs";

import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

import { GET as getDataset } from "@/app/api/dataset/route";
import { GET as getParams, POST as postParams } from "@/app/api/params/route";
import { POST as postSurface } from "@/app/api/surface/route";
import { POST as postUpload } from "@/app/api/uploads/vol-surface/route";
import { CACHE_TAGS } from "@/lib/cache";
import { COLLECTIONS } from "@/lib/db/collections";
import { resolveUnwindingDbName } from "@/lib/db/config";
import { parseVolSurfaceFile } from "@/lib/excel/parse-vol-surface";
import type { VolSurface } from "@/lib/engine/types";
import { normalizeVolSurface } from "@/lib/engine/vol-surface";
import { resetSurfaceMirror } from "@/lib/data/load";
import { resetWriteGuard } from "@/lib/server/write-guard";
import { fetchIndexAtDate } from "@/lib/market-data";
import { MOCK_NOW_ISO } from "@/lib/test/mocks/yahoo";

import unwindingOctober from "../fixtures/unwinding-surface-october.json";
import fixtureSurface from "../fixtures/surface.json";
import { startApiHarness } from "../helpers/api-harness";
import { seedFixtures, TEST_DESK_KEY } from "../helpers/test-database";

/** Expiring is a no-op outside a Next.js server; the spy shows whether a write expires the cached surface. */
const { expireTags } = vi.hoisted(() => ({ expireTags: vi.fn() }));
vi.mock("@/lib/cache", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/cache")>()), expireTags }));

/** The Unwinding Calculator's live October 2026 document, its seed, field for field. */
const UNWINDING = unwindingOctober as VolSurface;
const grid = (s: VolSurface) => {
  const n = normalizeVolSurface(s);
  return { expiries: n.expiries, moneyness: n.moneyness, strikes: n.strikes, volsPercent: n.volsPercent, nifty: n.referenceUnderlyingPrice, sensex: n.referenceSensexPrice };
};

let harness: Awaited<ReturnType<typeof startApiHarness>>;
let client: MongoClient;
let unwinding: Db;
/** The Yahoo closes on or before 1-Oct-2026: shown only for an index the October surface carries no price for. */
let anchors: Awaited<ReturnType<typeof fetchIndexAtDate>>;
const withKey = (url: string, init: RequestInit) => new Request(`http://localhost${url}`, { ...init, headers: { "x-desk-key": TEST_DESK_KEY } });
const unsetReferences = () =>
  unwinding.collection(COLLECTIONS.volSurfaces).updateOne({ monthKey: "2026-10" }, { $unset: { referenceUnderlyingPrice: "", referenceSensexPrice: "" } });

beforeAll(async () => {
  harness = await startApiHarness();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
  vi.setSystemTime(new Date(MOCK_NOW_ISO));
  anchors = await fetchIndexAtDate("2026-10-01");
  client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  unwinding = client.db(resolveUnwindingDbName());
});

afterAll(async () => {
  vi.useRealTimers();
  await client.close();
  await harness.stop();
});

beforeEach(async () => {
  resetWriteGuard();
  resetSurfaceMirror();
  await seedFixtures(harness.db);
  await unwinding.collection(COLLECTIONS.volSurfaces).deleteMany({});
  await unwinding.collection(COLLECTIONS.volSurfaces).insertOne({ ...UNWINDING, isActive: true, source: "Vol Surface for Oct26.xlsx", updatedAt: new Date() });
});

describe("Shared Surface · The Unwinding Calculator's Active Surface Is The Desk Surface", () => {
  it("Tests Read A Database Of Their Own, Never The Live One", () => {
    expect(resolveUnwindingDbName()).toBe("unwinding_calculator_test");
    expect(resolveUnwindingDbName({ MONGODB_DB: "hedging_sheet" })).toBe("unwinding_calculator");
    expect(resolveUnwindingDbName({ MONGODB_DB: "hedging_sheet", VERCEL_ENV: "preview" })).toBe("unwinding_calculator_preview");
  });

  it("Prices On The Unwinding Grid At The Reference Prices It Was Marked At, With This Desk's Pricing Params Grid", async () => {
    const body = await (await getDataset()).json();
    expect(body.surfaceSource).toBe("shared");
    // The grid and its Reference Prices are the document's own, not Yahoo's closes for the 1st.
    expect(anchors.sensexLevel).not.toBe(UNWINDING.referenceSensexPrice);
    expect(grid(body.surface)).toEqual(grid(UNWINDING));
    expect(body.surface.yahooReferencePrices).toBeUndefined();
    expect(body.surface.deepStrike).toBe(500);
    expect(body.surface.volsPercent.every((row: number[]) => row[0] === row[1])).toBe(true);
    expect(body.surface.pricingParams).toEqual(normalizeVolSurface(fixtureSurface as VolSurface).pricingParams);
  });

  it("Mirrors The Shared Grid Into The Desk Database", async () => {
    await getDataset();
    const mirrored = await harness.db.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(mirrored?.source).toBe("unwinding 2026-10");
    expect(grid(mirrored as unknown as VolSurface)).toEqual(grid(UNWINDING));
  });

  it("Expires The Cached Surface After A Mirror Write, So The Next Read Sees The Mirror And Writes Nothing", async () => {
    expireTags.mockClear();
    await getDataset();
    expect(expireTags).toHaveBeenCalledTimes(1);
    expect(expireTags).toHaveBeenCalledWith([CACHE_TAGS.surface]);
  });

  it("Many Reads At Once Mirror Once, And A Read Of The Grid Already Mirrored Writes Nothing", async () => {
    expireTags.mockClear();
    await Promise.all(Array.from({ length: 8 }, () => getDataset()));
    expect(expireTags).toHaveBeenCalledTimes(1);
    const stamp = (await harness.db.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" }))?.updatedAt;
    // Forgetting the instance's memory shows it is the content that holds the write back, not only the time since the last one.
    resetSurfaceMirror();
    expireTags.mockClear();
    await getDataset();
    await getDataset();
    expect(expireTags).not.toHaveBeenCalled();
    expect((await harness.db.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" }))?.updatedAt).toEqual(stamp);
  });

  it("A Grid With No Reference Prices Is Mirrored Once, Not On Every Read", async () => {
    await unsetReferences();
    expireTags.mockClear();
    await getDataset();
    resetSurfaceMirror();
    await getDataset();
    expect(expireTags).toHaveBeenCalledTimes(1);
  });

  it("A Surface With No Reference Price Shows The Yahoo Close On The 1st Of Its Month, And Never Stores It", async () => {
    await unsetReferences();
    const body = await (await getDataset()).json();
    expect(body.surface.referenceUnderlyingPrice).toBeUndefined();
    expect(body.surface.referenceSensexPrice).toBeUndefined();
    expect(body.surface.yahooReferencePrices).toEqual({ Nifty: anchors.niftyLevel, Sensex: anchors.sensexLevel });
    const mirrored = await harness.db.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(mirrored?.referenceSensexPrice).toBeUndefined();
    expect(mirrored).not.toHaveProperty("yahooReferencePrices");
    // Saving the grid it is shown with stores no Yahoo price either.
    const res = await postSurface(withKey("/api/surface", { method: "POST", body: JSON.stringify(body.surface) }));
    expect(res.status).toBe(200);
    expect((await res.json()).surface.yahooReferencePrices).toEqual({ Nifty: anchors.niftyLevel, Sensex: anchors.sensexLevel });
    const shared = await unwinding.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(shared?.referenceSensexPrice).toBeUndefined();
    expect(shared).not.toHaveProperty("yahooReferencePrices");
  });

  it("A Surface Carried Into A Later Month Keeps The Prices Of Its Own Month", async () => {
    vi.setSystemTime(new Date("2026-11-10T04:30:00.000Z"));
    try {
      const carried = await (await getDataset()).json();
      expect(carried.surface.monthKey).toBe("2026-11");
      expect(grid(carried.surface)).toEqual(grid(UNWINDING));
      await unsetReferences();
      const bare = await (await getDataset()).json();
      // With none of its own: October's Yahoo closes, the month its volatilities were marked in, not November's.
      expect(bare.surface.yahooReferencePrices).toEqual({ Nifty: anchors.niftyLevel, Sensex: anchors.sensexLevel });
    } finally {
      vi.setSystemTime(new Date(MOCK_NOW_ISO));
    }
  });

  it("Surface Parameters Set The Surface's Reference Prices, Saved Here And On The Unwinding Calculator's Surface", async () => {
    const { params } = await (await getParams()).json();
    const save = (body: object) => postParams(withKey("/api/params", { method: "POST", body: JSON.stringify({ params, ...body }) }));
    const res = await save({ reference: { Nifty: 25300, Sensex: 83000 } });
    expect(res.status).toBe(200);
    expect((await res.json()).surface).toMatchObject({ referenceUnderlyingPrice: 25300, referenceSensexPrice: 83000 });
    const shared = await unwinding.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(shared).toMatchObject({ referenceUnderlyingPrice: 25300, referenceSensexPrice: 83000, isActive: true });
    expect(grid(shared as unknown as VolSurface).volsPercent).toEqual(grid(UNWINDING).volsPercent);
    const own = await harness.db.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(own).toMatchObject({ referenceUnderlyingPrice: 25300, referenceSensexPrice: 83000 });
    const body = await (await getDataset()).json();
    expect(body.surface).toMatchObject({ referenceUnderlyingPrice: 25300, referenceSensexPrice: 83000 });
    // Blank is none: the Yahoo close on the 1st then stands in, shown and never stored.
    expect((await save({ reference: { Nifty: null, Sensex: 83000 } })).status).toBe(200);
    const cleared = await (await getDataset()).json();
    expect(cleared.surface.referenceUnderlyingPrice).toBeUndefined();
    expect(cleared.surface.yahooReferencePrices).toEqual({ Nifty: anchors.niftyLevel });
    // A price must be above 0, and only the desk month's surface takes one.
    expect((await save({ reference: { Nifty: -1, Sensex: 83000 } })).status).toBe(400);
    expect((await save({ monthKey: "2026-12", reference: { Nifty: 25300, Sensex: 83000 } })).status).toBe(400);
  });

  it("An Upload Keeps This Month's Stored Reference Prices Where The File Has None, And Reads A Desk Workbook's MarketData N2", async () => {
    const upload = async (rows: (string | number | Date | null)[][], mode?: "preview") => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), "MarketData");
      const form = new FormData();
      form.append("file", new File([XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer], "surface.xlsx"));
      if (mode) form.append("mode", mode);
      const res = await postUpload(withKey("/api/uploads/vol-surface", { method: "POST", body: form }));
      expect(res.status).toBe(200);
      return res.json();
    };
    const moneyness = [0.55, 1, 1.1];
    const vols = (d: string): (string | number | Date | null)[] => [null, new Date(`${d}T00:00:00.000Z`), 30, 30, 15, 14];
    const plain = await upload([[null, "Strike", "Deep", ...moneyness], vols("2026-11-26"), vols("2027-02-25")]);
    expect(plain.summary.referencePrices).toEqual({ Nifty: "kept", Sensex: "kept" });
    const shared = await unwinding.collection(COLLECTIONS.volSurfaces).findOne({ monthKey: "2026-10" });
    expect(grid(shared as unknown as VolSurface)).toMatchObject({ nifty: UNWINDING.referenceUnderlyingPrice, sensex: UNWINDING.referenceSensexPrice });
    // The desk workbook's row 2: N2 typed, the rest N2 times the Strike Change, with no label. 25,300 is a Nifty level.
    const marked = await upload([[null, "Strike", "Deep", ...moneyness], [null, null, 500, ...moneyness.map((m) => 25300 * m)], vols("2026-11-26")], "preview");
    expect(marked.surface).toMatchObject({ referenceUnderlyingPrice: 25300, referenceSensexPrice: UNWINDING.referenceSensexPrice });
    expect(marked.summary.referencePrices).toEqual({ Nifty: "file", Sensex: "kept" });
  });

  it("An Edited Grid Becomes The Unwinding Calculator's Active Surface Too", async () => {
    const { surface } = await (await getDataset()).json();
    const edited = { ...surface, volsPercent: surface.volsPercent.map((row: number[]) => row.map((v) => v + 1)) };
    const res = await postSurface(new Request("http://localhost/api/surface", { method: "POST", body: JSON.stringify(edited), headers: { "x-desk-key": TEST_DESK_KEY } }));
    expect(res.status).toBe(200);
    const docs = await unwinding.collection(COLLECTIONS.volSurfaces).find({}).toArray();
    expect(docs).toHaveLength(1);
    expect(docs[0]!.isActive).toBe(true);
    expect(grid(docs[0] as unknown as VolSurface)).toEqual(grid(edited));
    expect(docs[0]!.pricingParams).toEqual(UNWINDING.pricingParams);
    expect(grid((await (await getDataset()).json()).surface)).toEqual(grid(edited));
  });

  it("Without An Unwinding Surface The Desk Month Document Is Used", async () => {
    await unwinding.collection(COLLECTIONS.volSurfaces).deleteMany({});
    const body = await (await getDataset()).json();
    expect(body.surfaceSource).toBe("database");
    expect(grid(body.surface)).toEqual(grid(fixtureSurface as VolSurface));
  });

  it("One File Feeds Both Desks: The Unwinding Upload Sample Parses To Its Active Grid", () => {
    const bytes = readFileSync("tests/fixtures/unwinding-vol-surface-october.xlsx");
    const parsed = parseVolSurfaceFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "2026-10");
    // The sample stores each volatility to 4 decimals; the uploaded October file carries full precision.
    const { volsPercent, ...rest } = grid(parsed.surface);
    const { volsPercent: expected, ...expectedRest } = grid(UNWINDING);
    expect(rest).toEqual(expectedRest);
    volsPercent.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(expected[i]![j]!, 4)));
    expect(parsed.surface.pricingParams).toHaveLength(1);
    expect(parsed.surface.pricingParams[0]!.fwdSellRate).toBeCloseTo(0.066, 9);
  });
});
