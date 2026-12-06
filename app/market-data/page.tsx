"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Download, FileSpreadsheet, Gauge, Pencil, Plus, RefreshCw, RotateCcw, Save, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";

import { PairsTable } from "@/components/ui/desk-table";
import { FieldRow, NumberInput, Segmented } from "@/components/ui/fields";
import { PageIntro, Panel, SectionTitle } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { useDeskDialog } from "@/lib/context/desk-dialog-provider";
import { useWriteFetch } from "@/lib/context/desk-key-provider";
import { useDesk } from "@/lib/context/desk-provider";
import { useSurfaceUpload, type MarketStatus, type UploadReferenceFrom } from "@/lib/context/surface-upload-provider";
import { formatDate } from "@/lib/engine/dates";
import { rateCapSellingForward } from "@/lib/engine/rates";
import type { BidOffer, PricingParamPoint, PricingParams, Underlying, VolSurface } from "@/lib/engine/types";
import {
  isReferencePrice,
  pricingRowForMonth,
  referencePriceForUnderlying,
  referencePriceSource,
  SEED_SURFACE,
  storedReferencePrice,
  surfaceMonthLabel,
  withReferencePrices,
} from "@/lib/engine/vol-surface";
import { fmtIstTime, fmtPercent } from "@/lib/format";
import { QUOTE_UNDERLYING, UNDERLYINGS } from "@/lib/underlyings";
import { downloadSurfaceFile } from "@/lib/excel/excel-runtime";

/** The surface editor loads only on this tab; the placeholder keeps its height. */
const VolSurfaceGrid = dynamic(() => import("@/components/market/vol-surface-grid").then((m) => m.VolSurfaceGrid), {
  ssr: false,
  loading: () => <div className="hs-skeleton vol-grid-placeholder" data-testid="vol-grid-loading" />,
});

const SAMPLE_FILE = "/samples/Hedging_Sheet_Vol_Surface_Sample.xlsx";
const SOURCE_LABELS: Record<string, string> = { shared: "Shared With The Unwinding Calculator", database: "Desk Database" };
const now = () => fmtIstTime(new Date().toISOString());

type Grid = { volBump: number; incMargin: number; fullMargin: number; marginCost: number; fwdSellRate: number };

/** A month's Pricing Params row; a margin the row lacks takes the built in row of that month. */
function gridFrom(points: PricingParamPoint[], monthKey: string, fallbackFwd: number): Grid {
  const at = `${monthKey}-01`;
  const row = pricingRowForMonth(points, at);
  const seed = pricingRowForMonth(SEED_SURFACE.pricingParams, at);
  return {
    volBump: row?.volBump ?? 0,
    incMargin: row?.incMargin ?? seed?.incMargin ?? 0,
    fullMargin: row?.fullMargin ?? seed?.fullMargin ?? 0,
    marginCost: row?.marginCost ?? seed?.marginCost ?? 0,
    fwdSellRate: row?.fwdSellRate ?? fallbackFwd,
  };
}

/** Another month opened in the editor; null while it shows the desk month. */
type MonthData = { monthKey: string; params: PricingParams; pricingParams: PricingParamPoint[] };

const monthName = (key: string) => surfaceMonthLabel(key).replace(" Volatility Surface", "");

/** One height for every toolbar button: 44 px, the touch target. */
function ToolButton({
  icon: Icon,
  children,
  primary,
  spin,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: typeof Pencil; primary?: boolean; spin?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={cn("md-btn btn-animated", primary ? "btn-primary" : "btn-ghost", className)} {...rest}>
      <Icon className={cn("icon-sm", spin && "animate-spin")} aria-hidden />
      <span className="relative z-10">{children}</span>
    </button>
  );
}

function StatusRow({ status, testId }: { status: MarketStatus | null; testId: string }) {
  if (!status) return null;
  return (
    <p className={cn("md-status", `md-status--${status.tone}`)} role={status.tone === "error" ? "alert" : "status"} data-testid={testId}>
      {status.text}
    </p>
  );
}

type ParamRow = { label: string; value: ReactNode };

/** A Parameter and Value table that scrolls inside its own box. */
function ParamTable({ label, testId, rows }: { label: string; testId: string; rows: ParamRow[] }) {
  return (
    <div className="relative min-w-0">
      <div className="data-table-premium-wrap desk-table-scroll" tabIndex={0} role="region" aria-label={label}>
        <table className="data-table-premium min-w-full" data-testid={testId}>
          <thead>
            <tr>
              <th>Parameter</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="md-param-label font-semibold">{row.label}</td>
                <td className="md-param-value">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SurfaceParamsEditor() {
  const { market, inputs, applyMarket, refreshDataset } = useDesk();
  const { toast } = useDeskDialog();
  const writeFetch = useWriteFetch();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PricingParams | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<MarketStatus | null>(null);
  const [month, setMonth] = useState<MonthData | null>(null);
  const [refDraft, setRefDraft] = useState<Record<Underlying, number | null> | null>(null);
  const deskMonth = market.surface.monthKey;
  const monthKey = month?.monthKey ?? deskMonth;
  const baseParams = month?.params ?? market.params;
  const saved = useMemo(
    () => gridFrom(month?.pricingParams ?? market.surface.pricingParams, monthKey, baseParams.forwardSellRate),
    [month, market.surface.pricingParams, monthKey, baseParams.forwardSellRate],
  );
  const params = draft ?? baseParams;
  const g = grid ?? saved;
  const linked = params.rateCurve.every((p) => p.linkedToPremiumRate) ? "Y" : params.rateCurve.every((p) => !p.linkedToPremiumRate) ? "N" : "M";
  const sellingCap = rateCapSellingForward(params, inputs.premiumRate);
  // The levels the desk marked the desk month's surface at, as stored with it; blank for none.
  const storedRefs = Object.fromEntries(UNDERLYINGS.map((u) => [u, storedReferencePrice(market.surface, u) ?? null])) as Record<Underlying, number | null>;
  const refs = refDraft ?? storedRefs;

  const edit = (patch: Partial<PricingParams>) => setDraft({ ...params, ...patch });
  const editGrid = (patch: Partial<Grid>) => setGrid({ ...g, ...patch });
  const editPoint = (i: number, patch: Partial<PricingParams["rateCurve"][number]>) =>
    edit({ rateCurve: params.rateCurve.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  const start = () => {
    setDraft(market.params);
    setGrid(saved);
    setRefDraft(storedRefs);
    setStatus(null);
    setEditing(true);
  };
  const cancel = () => {
    setDraft(null);
    setGrid(null);
    setRefDraft(null);
    setMonth(null);
    setEditing(false);
  };

  /** Opens another month: its saved parameters, or for a new month the latest earlier ones it starts from. */
  const pickMonth = async (key: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || key === monthKey) return;
    if (key === deskMonth) {
      setMonth(null);
      setDraft(market.params);
      setGrid(gridFrom(market.surface.pricingParams, key, market.params.forwardSellRate));
      setStatus(null);
      return;
    }
    try {
      const res = await fetch(`/api/params?month=${key}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { params: PricingParams; pricingParams: PricingParamPoint[]; storedMonth: string | null };
      setMonth({ monthKey: key, params: data.params, pricingParams: data.pricingParams });
      setDraft(data.params);
      setGrid(gridFrom(data.pricingParams, key, data.params.forwardSellRate));
      setStatus({
        tone: "ok",
        text: data.storedMonth === key ? `Loaded ${monthName(key)} From Desk Database` : `${monthName(key)} Is New: It Starts From The Latest Earlier Month Until Saved`,
      });
    } catch {
      setStatus({ tone: "error", text: `Not Loaded: ${monthName(key)} Could Not Be Read From The Desk Database.` });
    }
  };

  const save = async () => {
    const years = params.rateCurve.map((p) => p.years);
    if (years.some((y, i) => !Number.isFinite(y) || y < 0 || (i > 0 && y <= years[i - 1]!))) {
      setStatus({ tone: "error", text: "Not Saved: Rate Curve Tenors Must Rise Strictly From Zero Or More." });
      return;
    }
    if ([...Object.values(g), params.rateCapSellingForward ?? 0].some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
      setStatus({ tone: "error", text: "Not Saved: Volatility Bump, The Margins, The Forward Sell Rate And The Rate Caps Must Be Between 0% And 100%." });
      return;
    }
    if (Object.values(refs).some((v) => v != null && !isReferencePrice(v))) {
      setStatus({ tone: "error", text: "Not Saved: Each Reference Price Must Be Above 0, Or Blank." });
      return;
    }
    setBusy(true);
    try {
      // The Reference Prices belong to the desk month's surface; another month saves its parameters only.
      const body = { params, grid: g, monthKey, ...(month ? {} : { reference: refs }) };
      const res = await writeFetch("/api/params", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res) return;
      const data = await res.json();
      if (!res.ok) {
        setStatus({ tone: "error", text: `Not Saved: ${data.issues?.[0] ?? data.error ?? "The Save Failed."}` });
        return;
      }
      if (data.monthKey === deskMonth) applyMarket({ params: data.params, ...(data.surface ? { surface: data.surface } : {}) });
      cancel();
      const name = monthName(data.monthKey);
      if (data.persisted === false) {
        setStatus({ tone: "warn", text: `Applied For This Session: Surface Parameters For ${name} · ${now()}` });
        toast("Surface Parameters Applied For This Session");
      } else {
        setStatus({ tone: "ok", text: `Saved To Desk Database: Surface Parameters For ${name} · ${now()}` });
        toast(`Surface Parameters Saved For ${name}`);
      }
    } catch {
      setStatus({ tone: "error", text: "Not Saved: The Desk Database Could Not Be Reached." });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    cancel();
    const fresh = await refreshDataset();
    setStatus(fresh ? { tone: "ok", text: `Reloaded From Desk Database · ${now()}` } : { tone: "error", text: "Not Reloaded: The Desk Database Could Not Be Reached." });
    if (fresh) toast("Surface Parameters Reloaded");
  };

  const pctCell = (value: number, onChange: (v: number) => void, testId: string) =>
    editing ? <NumberInput kind="percent" digits={2} suffix="%" value={value} onChange={onChange} testId={testId} /> : fmtPercent(value, 2);

  // The levels the surface is marked at, saved with it and with the Unwinding Calculator's surface. Blank: none, and the
  // Yahoo close on or before the 1st of its month is used. Their own table, so the parameters' table keeps its height.
  const refRows: ParamRow[] = UNDERLYINGS.map((u) => {
    const yahoo = market.surface.yahooReferencePrices?.[u];
    return {
      label: `Reference ${u} Price`,
      value:
        editing && !month ? (
          <NumberInput
            digits={2}
            value={refs[u] ?? NaN}
            placeholder="Blank: Yahoo Close On The 1st"
            onChange={(v) => setRefDraft({ ...refs, [u]: v })}
            onBlankChange={() => setRefDraft({ ...refs, [u]: null })}
            testId={`param-ref-${u}`}
            ariaLabel={`Reference ${u} Price`}
          />
        ) : month ? (
          "Set On The Desk Month's Surface"
        ) : refs[u] != null ? (
          price(refs[u])
        ) : (
          `Not Set: Yahoo Close On The 1st${yahoo ? ` ${price(yahoo)}` : ""} Used`
        ),
    };
  });

  const rows: ParamRow[] = [
    {
      label: "Month",
      value: editing ? (
        <input
          type="month"
          value={monthKey}
          onChange={(e) => void pickMonth(e.target.value)}
          aria-label="Month"
          data-testid="param-month"
          className="input-glow h-9 w-full min-w-0 rounded-xl border border-[color:var(--ar-border)] bg-[color:var(--ar-input-bg)] px-3 font-ui text-body tabular-nums outline-none focus:border-gold"
        />
      ) : (
        market.surface.label.replace(" Volatility Surface", "")
      ),
    },
    {
      label: "Bid Or Offer",
      value: editing ? (
        <Segmented<BidOffer>
          label="Bid Or Offer"
          testId="bid-offer"
          value={params.bidOffer}
          onChange={(v) => edit({ bidOffer: v })}
          options={[
            { value: "B", label: "Bid" },
            { value: "O", label: "Offer" },
          ]}
        />
      ) : params.bidOffer === "O" ? (
        "Offer"
      ) : (
        "Bid"
      ),
    },
    { label: "Volatility Bump", value: pctCell(g.volBump, (v) => editGrid({ volBump: v }), "param-vol-bump") },
    { label: "Incremental Margin", value: pctCell(g.incMargin, (v) => editGrid({ incMargin: v }), "param-inc-margin") },
    { label: "Full Margin", value: pctCell(g.fullMargin, (v) => editGrid({ fullMargin: v }), "param-full-margin") },
    { label: "Margin Cost", value: pctCell(g.marginCost, (v) => editGrid({ marginCost: v }), "param-margin-cost") },
    { label: "Forward Sell Rate", value: pctCell(g.fwdSellRate, (v) => editGrid({ fwdSellRate: v }), "param-fwd-sell") },
    {
      label: "Dividend Bid Or Offer Factor",
      value: editing ? (
        <NumberInput value={params.dividendBidOfferMultiplier} onChange={(v) => edit({ dividendBidOfferMultiplier: v })} testId="param-dividend-factor" />
      ) : (
        params.dividendBidOfferMultiplier.toFixed(2)
      ),
    },
    { label: "Rate Cap While Buying Forward", value: pctCell(params.rateCapBuyingForward, (v) => edit({ rateCapBuyingForward: v }), "param-cap-buying") },
    {
      label: "Rate Cap While Selling Forward",
      value: editing ? (
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <NumberInput kind="percent" digits={2} suffix="%" value={sellingCap} onChange={(v) => edit({ rateCapSellingForward: v })} testId="param-cap-selling" />
          </div>
          {params.rateCapSellingForward != null ? (
            <button
              type="button"
              className="md-icon-btn btn-ghost btn-animated"
              title="Follow The Rate Curve"
              aria-label="Follow The Rate Curve"
              data-testid="param-cap-selling-reset"
              onClick={() => edit({ rateCapSellingForward: undefined })}
            >
              <RotateCcw className="icon-sm" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : Number.isFinite(sellingCap) ? (
        fmtPercent(sellingCap, 2)
      ) : (
        <span title="Follows The Premium Growth Rate, Which Is Not Entered Yet">-</span>
      ),
    },
    {
      label: "Premium Growth Rate Link",
      value: editing ? (
        <Segmented<"Y" | "N" | "M">
          label="Premium Growth Rate Link"
          testId="param-link"
          value={linked}
          onChange={(v) => v !== "M" && edit({ rateCurve: params.rateCurve.map((p) => ({ ...p, linkedToPremiumRate: v === "Y" })) })}
          options={[
            { value: "Y", label: "All Linked" },
            { value: "N", label: "None Linked" },
          ]}
        />
      ) : linked === "Y" ? (
        "All Points Linked"
      ) : linked === "N" ? (
        "No Points Linked"
      ) : (
        "Some Points Linked"
      ),
    },
    { label: "Rate Curve Points", value: `${params.rateCurve.length} Tenors` },
  ];

  return (
    <Panel index={2}>
      <SectionTitle
        icon={SlidersHorizontal}
        subtitle="Every Value The Pricer Reads From The Pricing Parameters. Saving Writes Them To This Month In The Desk Database."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            {editing ? (
              <>
                <ToolButton icon={Save} primary disabled={busy} onClick={() => void save()} data-testid="save-params">
                  {busy ? "Saving" : "Save"}
                </ToolButton>
                <ToolButton icon={X} onClick={cancel} data-testid="cancel-params">
                  Cancel
                </ToolButton>
              </>
            ) : (
              <ToolButton icon={Pencil} onClick={start} data-testid="edit-params">
                Edit Parameters
              </ToolButton>
            )}
            <ToolButton icon={RotateCcw} onClick={() => void reset()} data-testid="reset-params">
              Reset
            </ToolButton>
          </div>
        }
      >
        Surface Parameters
      </SectionTitle>
      <StatusRow status={status} testId="params-status" />
      <div className="flex flex-col gap-4">
        <ParamTable label="Surface Parameters" testId="surface-params-table" rows={rows} />
        <ParamTable label="Surface Reference Prices" testId="surface-reference-table" rows={refRows} />
        <div className="min-w-0">
          <div className="relative min-w-0">
            <div className="data-table-premium-wrap desk-table-scroll" tabIndex={0} role="region" aria-label="Rate Curve Points">
              <table className="data-table-premium min-w-full" data-testid="rate-curve-editor">
                <thead>
                  <tr>
                    <th className="text-right">Tenor In Years</th>
                    <th className="text-right">Rate %</th>
                    {editing ? <th className="text-right">Remove</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {params.rateCurve.map((p, i) => (
                    <tr key={i}>
                      <td className="text-right" data-kind="number">
                        {editing ? (
                          <div className="md-cell-input">
                            <NumberInput digits={2} value={p.years} onChange={(v) => editPoint(i, { years: v })} testId={`curve-years-${i}`} ariaLabel={`Tenor In Years, Point ${i + 1}`} />
                          </div>
                        ) : (
                          p.years.toFixed(2)
                        )}
                      </td>
                      <td className="text-right" data-kind="number">
                        {editing ? (
                          <div className="md-cell-input">
                            <NumberInput
                              digits={2}
                              value={p.ratePercent}
                              disabled={p.linkedToPremiumRate}
                              onChange={(v) => editPoint(i, { ratePercent: v })}
                              testId={`curve-rate-${i}`}
                              ariaLabel={`Rate %, Point ${i + 1}`}
                            />
                          </div>
                        ) : (
                          p.ratePercent.toFixed(2)
                        )}
                      </td>
                      {editing ? (
                        <td className="text-right">
                          <button
                            type="button"
                            className="md-icon-btn btn-ghost btn-animated"
                            disabled={params.rateCurve.length <= 1}
                            onClick={() => edit({ rateCurve: params.rateCurve.filter((_, j) => j !== i) })}
                            aria-label={`Remove Tenor ${p.years} Years`}
                            data-testid={`curve-remove-${i}`}
                          >
                            <Trash2 className="icon-sm" aria-hidden />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {editing ? (
            <ToolButton
              icon={Plus}
              className="mt-3"
              onClick={() => {
                const last = params.rateCurve[params.rateCurve.length - 1];
                edit({ rateCurve: [...params.rateCurve, { years: (last?.years ?? 0) + 1, ratePercent: last?.ratePercent ?? 6.5, linkedToPremiumRate: false }] });
              }}
              data-testid="curve-add"
            >
              Add Tenor
            </ToolButton>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

/** Where a Reference Price comes from: the surface's own, or the Yahoo close on or before the 1st of its month when it has none. */
// No brackets in the desk's copy, so the Yahoo source reads with a comma.
const REFERENCE_SOURCE = { surface: "From The Surface", yahoo: "Yahoo Close On The 1st, No Surface Price" } as const;
const REFERENCE_CHIP = { surface: "From The Surface", yahoo: "Yahoo Close" } as const;
const UPLOAD_REFERENCE_FROM: Record<UploadReferenceFrom, string> = {
  file: "From The File",
  kept: "Kept From This Month's Stored Surface",
  yahoo: REFERENCE_SOURCE.yahoo,
};
const price = (v: number) => (v > 0 ? v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-");

/**
 * The Reference Nifty and Sensex Prices: the levels the desk marked the surface at, stored with it, or the Yahoo closes on or
 * before the 1st of the surface's month where it has none; each says which. The desk may type its own on top: kept with this
 * desk's inputs and priced on a copy of the surface, it is never saved to the shared surface, which the Unwinding and Swap
 * desks read too. The surface's own prices are set in Surface Parameters.
 */
function ReferencePrices() {
  const { inputs, setInputs, market } = useDesk();
  const [errors, setErrors] = useState<Partial<Record<Underlying, string>>>({});
  const overrides = inputs.referencePriceOverrides ?? {};
  const set = (u: Underlying, v: number | null) => {
    setErrors((e) => ({ ...e, [u]: undefined }));
    setInputs((prev) => {
      const next = { ...(prev.referencePriceOverrides ?? {}) };
      if (v == null) delete next[u];
      else next[u] = v;
      return { referencePriceOverrides: Object.keys(next).length ? next : undefined };
    });
  };
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="reference-prices">
      {UNDERLYINGS.map((u) => {
        const base = referencePriceForUnderlying(market.surface, u);
        const source = referencePriceSource(market.surface, u);
        const from = source ? REFERENCE_SOURCE[source] : "No Surface Or Yahoo Price";
        const resetTo = source === "yahoo" ? "The Yahoo Close" : "The Surface Price";
        const edited = isReferencePrice(overrides[u]);
        const shown = edited ? overrides[u]! : base;
        // The chip names the source; the line under it says it in full where the chip cannot: over an edit, or a Yahoo close.
        const line = edited ? `${from} ${price(base)}` : source === "surface" ? null : from;
        return (
          <FieldRow
            key={u}
            label={`Reference ${u} Price`}
            error={errors[u] ?? null}
            info="referencePrice"
            infoTestId={`info-referencePrice-${u}`}
            hint={line ? <span data-testid={`reference-price-${u}-source`}>{line}</span> : undefined}
          >
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <NumberInput
                  value={shown > 0 ? shown : NaN}
                  digits={2}
                  testId={`reference-price-${u}`}
                  ariaLabel={`Reference ${u} Price`}
                  invalid={Boolean(errors[u])}
                  placeholder="Eg 25,000"
                  onChange={(v) => (isReferencePrice(v) ? set(u, v) : setErrors((e) => ({ ...e, [u]: `Enter A Price Above 0, Or Reset To ${resetTo}` })))}
                  onBlankChange={() => set(u, null)}
                />
              </div>
              <span
                data-testid={`reference-price-${u}-status`}
                title={edited ? undefined : from}
                className={cn(
                  "inline-flex shrink-0 items-center rounded-full border px-2 font-ui text-caption font-bold leading-5",
                  edited ? "border-amber-400/50 text-amber-900" : "border-emerald-400/50 text-emerald-800",
                )}
              >
                {edited ? "Edited" : source ? REFERENCE_CHIP[source] : "No Price"}
              </span>
              <button
                type="button"
                disabled={!edited}
                onClick={() => set(u, null)}
                title={`Reset To ${resetTo}`}
                aria-label={`Reset Reference ${u} Price To ${resetTo}`}
                data-testid={`reference-price-${u}-reset`}
                className="glass-control inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
              >
                <RotateCcw className="icon-sm" aria-hidden />
              </button>
            </div>
          </FieldRow>
        );
      })}
    </div>
  );
}

export default function MarketDataPage() {
  const { inputs, market, datasetSource, datasetLoading, datasetFetchedAt, datasetError, applyMarket, refreshDataset } = useDesk();
  const { toast } = useDeskDialog();
  const writeFetch = useWriteFetch();
  const upload = useSurfaceUpload();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<number[][]>([]);
  const [invalidCells, setInvalidCells] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reloading, setReloading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Market data shows the quote underlying's terms until an underlying is chosen.
  const u = inputs.underlying || QUOTE_UNDERLYING;
  const surface = market.surface;
  // What this desk prices on: the shared surface with any Reference Price typed here. Saves and uploads use the shared one.
  const priced = withReferencePrices(surface, inputs.referencePriceOverrides);
  const lastExpiry = surface.expiries[surface.expiries.length - 1];
  const { setStatus } = upload;
  const firstLoad = datasetLoading && !datasetFetchedAt;

  const startEdit = () => {
    setDraft(surface.volsPercent.map((row) => [...row]));
    setInvalidCells(0);
    setEditing(true);
  };

  const save = async () => {
    if (invalidCells > 0) return;
    setBusy(true);
    try {
      const next: VolSurface = { ...surface, volsPercent: draft };
      const res = await writeFetch("/api/surface", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!res) return;
      const data = await res.json();
      if (!res.ok) {
        setStatus({ tone: "error", text: `Not Saved: ${data.issues?.[0] ?? data.error ?? "The Save Failed."}` });
        return;
      }
      applyMarket({ surface: data.surface });
      setEditing(false);
      if (data.persisted) {
        setStatus({ tone: "ok", text: `Saved To Desk Database: ${surface.label} · ${now()}` });
        toast("Surface Saved");
      } else {
        setStatus({ tone: "warn", text: `Applied For This Session: ${surface.label} · ${now()}` });
        toast("Surface Applied For This Session");
      }
    } catch {
      setStatus({ tone: "error", text: "Not Saved: The Desk Database Could Not Be Reached." });
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    setReloading(true);
    const fresh = await refreshDataset();
    setReloading(false);
    if (fresh) {
      setStatus({ tone: "ok", text: `Reloaded From Desk Database · ${now()}` });
      toast("Surface Reloaded");
    } else setStatus({ tone: "error", text: "Not Reloaded: The Desk Database Could Not Be Reached." });
  };

  const downloadCurrent = () =>
    void downloadSurfaceFile(market, inputs.valuationDate, inputs.premiumRate).catch(() =>
      setStatus({ tone: "error", text: "Download Failed: The Surface File Could Not Be Built." }),
    );

  const downloadSample = () => {
    const a = document.createElement("a");
    a.href = SAMPLE_FILE;
    a.download = SAMPLE_FILE.split("/").pop()!;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const preview = upload.preview;
  const previewVols = preview ? preview.surface.volsPercent.flat().filter((v) => Number.isFinite(v)) : [];

  return (
    <div className="md-page flex w-full flex-col gap-4">
      <PageIntro tab="market-data" title="Market Data" subtitle="The active volatility surface and the surface parameters the Pricer reads." />
      <Panel>
        <SectionTitle icon={Gauge}>Headline</SectionTitle>
        <PairsTable
          testId="table-market-headline"
          title="Headline"
          items={[
            { label: "Surface", value: surface.label.replace(" Volatility Surface", ""), kind: "text" },
            { label: "Source", value: SOURCE_LABELS[datasetSource] ?? "Built In Surface", kind: "text" },
            { label: "Fetched At", value: datasetFetchedAt ? fmtIstTime(datasetFetchedAt) : null, kind: "text" },
            { label: "Bid Or Offer", value: market.params.bidOffer === "O" ? "Offer" : "Bid", kind: "text" },
            { label: "Expiry Rows", value: surface.expiries.length, kind: "integer" },
            { label: "Strike Columns", value: surface.moneyness.length, kind: "integer" },
            { label: `Reference ${u} Price`, value: referencePriceForUnderlying(priced, u) || null, kind: "number" },
            { label: "Forward Sell Rate This Month", value: pricingRowForMonth(surface.pricingParams, inputs.valuationDate)?.fwdSellRate ?? null, kind: "percent" },
          ]}
        />
        <ReferencePrices />
      </Panel>
      <Panel index={1}>
        <SectionTitle
          icon={FileSpreadsheet}
          subtitle={`${surface.label}. Volatility In %. Expiries beyond ${lastExpiry ? formatDate(lastExpiry) : "the last row"} read the last row.`}
        >
          Volatility Surface
        </SectionTitle>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xlsm,.xls"
          className="hidden"
          data-testid="surface-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload.choose(file);
          }}
        />
        <div className="md-toolbar" role="toolbar" aria-label="Volatility Surface" data-testid="surface-toolbar">
          {editing ? (
            <>
              <ToolButton icon={Check} primary disabled={busy || invalidCells > 0} onClick={() => void save()} data-testid="save-surface">
                {busy ? "Saving" : "Save Surface"}
              </ToolButton>
              <ToolButton icon={X} onClick={() => setEditing(false)} data-testid="discard-surface">
                Cancel
              </ToolButton>
            </>
          ) : (
            <ToolButton icon={Pencil} disabled={firstLoad || upload.busy || Boolean(preview)} onClick={startEdit} data-testid="edit-surface">
              Edit Surface
            </ToolButton>
          )}
          <ToolButton icon={Upload} disabled={upload.busy || editing} onClick={() => fileRef.current?.click()} data-testid="upload-surface">
            {upload.busy ? "Uploading" : "Upload Surface"}
          </ToolButton>
          <ToolButton icon={Download} disabled={editing || firstLoad} onClick={downloadCurrent} data-testid="download-surface">
            Download Current Surface
          </ToolButton>
          <ToolButton icon={FileSpreadsheet} onClick={downloadSample} data-testid="download-sample">
            Download Sample
          </ToolButton>
          <ToolButton icon={RefreshCw} spin={reloading} disabled={reloading || editing} onClick={() => void reload()} data-testid="reload-surface">
            {reloading ? "Reloading" : "Reload From Desk Database"}
          </ToolButton>
        </div>
        <StatusRow status={upload.status} testId="market-status" />
        {editing && invalidCells > 0 ? (
          <p className="md-status md-status--error" role="alert" data-testid="surface-invalid">
            {invalidCells} {invalidCells === 1 ? "Cell Needs" : "Cells Need"} A Volatility Above 0 And At Most 200. Save Is Off Until Every Cell Is Valid.
          </p>
        ) : null}
        {preview ? (
          <div className="md-preview" role="region" aria-label="Upload Preview" data-testid="upload-preview">
            <p className="font-ui text-body font-semibold text-ink">Upload Preview: Nothing Is Saved Until You Confirm</p>
            {preview.summary.warnings?.length ? (
              <ul className="hs-warning font-ui" role="status" data-testid="upload-warnings">
                {preview.summary.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
            <PairsTable
              testId="table-upload-preview"
              title="Upload Preview"
              items={[
                { label: "File", value: preview.file.name, kind: "text" },
                { label: "Month", value: preview.surface.label.replace(" Volatility Surface", ""), kind: "text" },
                { label: "Expiry Rows", value: preview.summary.expiries, kind: "integer" },
                { label: "Strike Columns", value: preview.summary.strikePercents, kind: "integer" },
                { label: "First Expiry", value: preview.surface.expiries[0]?.slice(0, 10) ?? null, kind: "date" },
                { label: "Last Expiry", value: preview.surface.expiries.at(-1)?.slice(0, 10) ?? null, kind: "date" },
                { label: "Lowest Volatility %", value: previewVols.length ? Math.min(...previewVols) : null, kind: "number" },
                { label: "Highest Volatility %", value: previewVols.length ? Math.max(...previewVols) : null, kind: "number" },
                // Each Reference Price and where it comes from: an upload never swaps a stored price for a Yahoo close.
                ...UNDERLYINGS.map((name) => {
                  const from = preview.summary.referencePrices?.[name];
                  const level = referencePriceForUnderlying(preview.surface, name);
                  return { label: `Reference ${name} Price`, value: `${price(level)} · ${from ? UPLOAD_REFERENCE_FROM[from] : "-"}`, kind: "text" as const };
                }),
              ]}
            />
            <VolSurfaceGrid surface={preview.surface} asOf="" testId="preview-grid" />
            <div className="md-toolbar">
              <ToolButton icon={Check} primary disabled={upload.busy} onClick={() => void upload.confirm()} data-testid="confirm-upload">
                {upload.busy ? "Uploading" : "Confirm Upload"}
              </ToolButton>
              <ToolButton icon={X} disabled={upload.busy} onClick={upload.cancel} data-testid="cancel-upload">
                Cancel Upload
              </ToolButton>
            </div>
          </div>
        ) : null}
        <VolSurfaceGrid
          key={editing ? "editing" : "viewing"}
          surface={priced}
          asOf={inputs.valuationDate}
          editing={editing}
          draft={draft}
          loading={firstLoad}
          error={datasetError}
          onInvalidChange={setInvalidCells}
          onCellChange={(r, c, v) =>
            setDraft((prev) => {
              const next = prev.map((row) => [...row]);
              if (next[r]) next[r]![c] = v;
              return next;
            })
          }
        />
      </Panel>
      <SurfaceParamsEditor />
    </div>
  );
}
