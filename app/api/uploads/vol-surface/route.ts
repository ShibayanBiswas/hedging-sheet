import { NextResponse } from "next/server";

import { deskMonthKey, loadActiveParams, loadActiveSurface, ReferenceDataError, saveReferenceData, withYahooFallback } from "@/lib/data/load";
import { monthKeySchema, pricingParamsSchema, schemaIssues, volSurfaceSchema } from "@/lib/db/schemas";
import type { Underlying } from "@/lib/engine/types";
import { deepMismatchCount, isReferencePrice, normalizeVolSurface, referencePriceForUnderlying, withMonthScalars } from "@/lib/engine/vol-surface";
import { guardWrite } from "@/lib/server/write-guard";
import { UNDERLYINGS } from "@/lib/underlyings";
import { looksLikeExcel, MAX_UPLOAD_BYTES, uploadProblem } from "@/lib/upload-limits";
import { parseVolSurfaceFile } from "@/lib/excel/parse-vol-surface";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FORM_OVERHEAD = 64 * 1024;

const bad = (issue: string, status = 400) => NextResponse.json({ error: issue, issues: [issue] }, { status });

/**
 * Reads an uploaded surface workbook. With mode=preview the parsed surface is checked and returned and nothing is written;
 * without it the surface, and any surface parameters in the file, replace this month in one transaction, and the
 * grid becomes the Unwinding Calculator's active surface, so one file feeds both desks. summary.referencePrices says where
 * each Reference Price comes from: the file, kept from this month's stored surface, or the Yahoo close on the 1st.
 */
export async function POST(req: Request) {
  const blocked = guardWrite(req, MAX_UPLOAD_BYTES + FORM_OVERHEAD);
  if (blocked) return blocked;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return bad("Choose An Excel File.");
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return bad("Choose An Excel File.");
  const problem = uploadProblem({ name: file.name || "", size: file.size });
  if (problem) return bad(problem, file.size > MAX_UPLOAD_BYTES ? 413 : 400);
  const buffer = await file.arrayBuffer();
  if (!looksLikeExcel(new Uint8Array(buffer.slice(0, 4)))) return bad("The File Is Not In Excel Format.");

  const month = monthKeySchema.safeParse(String(form.get("monthKey") || "") || deskMonthKey());
  if (!month.success) return bad("Choose the month as YYYY-MM.");

  let parsed;
  try {
    parsed = parseVolSurfaceFile(buffer, month.data);
  } catch (err) {
    return bad(err instanceof Error ? err.message : "The Excel file could not be read.");
  }

  const params = Object.keys(parsed.params).length ? { ...(await loadActiveParams()).params, ...parsed.params } : null;
  // The active surface is read only when the file needs it, so a complete file's preview reads, and writes, nothing.
  let loaded: Awaited<ReturnType<typeof loadActiveSurface>> | null = null;
  const activeSurface = async () => (loaded ??= await loadActiveSurface());
  // A file with one Surface Parameters point, the Unwinding Calculator's layout, keeps the desk's dated
  // Pricing Params grid and sets that point's bump and forward sell rate from its month onward.
  if (parsed.surface.pricingParams.length === 1) {
    const { volBump, fwdSellRate } = parsed.surface.pricingParams[0]!;
    parsed.surface.pricingParams = withMonthScalars((await activeSurface()).surface.pricingParams, parsed.surface.monthKey, { volBump, fwdSellRate });
  }
  // A desk workbook's MarketData N2 names no index: it is the book's, the one whose price it is nearer.
  const level = parsed.unlabelledReferencePrice;
  if (level) {
    const shown = (await activeSurface()).surface;
    const nearer = (u: Underlying) => Math.abs(Math.log(level / referencePriceForUnderlying(shown, u)));
    if (UNDERLYINGS.every((u) => referencePriceForUnderlying(shown, u) > 0)) parsed.surface[nearer("Nifty") <= nearer("Sensex") ? "referenceUnderlyingPrice" : "referenceSensexPrice"] ??= level;
  }
  // A Reference Price the file does not carry keeps the one stored with this month's surface, typed or uploaded: an upload
  // never swaps the desk's price for a Yahoo close. With none stored either, the Yahoo close on the 1st is shown, and said so.
  const referencePrices: Record<Underlying, "file" | "kept" | "yahoo"> = { Nifty: "yahoo", Sensex: "yahoo" };
  for (const [u, key] of [["Nifty", "referenceUnderlyingPrice"], ["Sensex", "referenceSensexPrice"]] as const) {
    if (isReferencePrice(parsed.surface[key])) {
      referencePrices[u] = "file";
      continue;
    }
    const active = await activeSurface();
    if (active.gridMonth === parsed.surface.monthKey && isReferencePrice(active.surface[key])) {
      parsed.surface[key] = active.surface[key];
      referencePrices[u] = "kept";
    }
  }
  const surface = await withYahooFallback(normalizeVolSurface(parsed.surface));
  const summary = {
    expiries: surface.expiries.length,
    strikePercents: surface.moneyness.length,
    deepAdjusted: deepMismatchCount(parsed.surface),
    referencePrices,
    warnings: parsed.warnings,
  };

  if (form.get("mode") === "preview") {
    const issues = [
      ...(volSurfaceSchema.safeParse(parsed.surface).error ? schemaIssues(volSurfaceSchema.safeParse(parsed.surface).error!) : []),
      ...(params && pricingParamsSchema.safeParse(params).error ? schemaIssues(pricingParamsSchema.safeParse(params).error!) : []),
    ];
    if (issues.length) return NextResponse.json({ error: "The Excel file is not a complete surface.", issues }, { status: 400 });
    return NextResponse.json({ ok: true, preview: true, surface, params, persisted: false, summary });
  }

  const source = `upload ${file.name.replace(/[^\w .-]/g, "").slice(0, 120)}`;
  try {
    const persisted = await saveReferenceData(
      // The parameters go with the surface's own month, the one the form chose, not always the desk month.
      { surface: parsed.surface, params: params ? { values: params, monthKey: parsed.surface.monthKey } : undefined, shareGrid: true },
      source,
    );
    return NextResponse.json({ ok: true, surface, params, persisted, summary });
  } catch (err) {
    if (err instanceof ReferenceDataError) return NextResponse.json({ error: "The Excel file is not a complete surface.", issues: err.issues }, { status: 400 });
    return NextResponse.json({ error: "The Volatility Surface could not be saved.", issues: ["Nothing was saved. Try again."] }, { status: 500 });
  }
}
