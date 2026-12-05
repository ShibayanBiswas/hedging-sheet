"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { ArrowUp, CalendarClock, Check, ClipboardPaste, CloudDownload, Coins, Gauge, Layers, LineChart, Percent, Plus, RefreshCw, RotateCcw, ScrollText, Wand2, X, type LucideIcon } from "lucide-react";

import { BulkEditDialog } from "@/components/inputs/bulk-edit-dialog";
import { noteTestId, useCorrect } from "@/components/inputs/field-corrections";
import { ChoiceSelect, CountPicker, DateInput, FieldNote, FieldRow, NumberInput, Segmented, Toggle } from "@/components/ui/fields";
import { InfoPopover } from "@/components/ui/info-popover";
import { useDeskDialog } from "@/lib/context/desk-dialog-provider";
import { useFieldErrors } from "@/lib/context/field-errors";
import { useDesk, type DailyVolStatus } from "@/lib/context/desk-provider";
import { focusField } from "@/lib/validation/field-focus";
import type { HelpKey } from "@/lib/manual/field-help";
import { autoHedgeStrike, linkedPremiumRate } from "@/lib/engine/defaults";
import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { MAX_PAYOFF_ROWS, MAX_POSITIONS } from "@/lib/engine/payoff";
import { annualVolFromDaily, dailyVolFromAnnual } from "@/lib/engine/volatility";
import { forwardSellRateForMonth } from "@/lib/engine/vol-surface";
import { continuationMonths, EXPIRY_WEEKDAY, expiriesEvery, MAX_EXPIRIES, medianExpiryIndex, MIN_EXPIRIES, quarterlyExpiries, resizeList, WEEKDAY_NAMES } from "@/lib/engine/schedule";
import { percentFromLevel, rupeeStrike, startLevel } from "@/lib/engine/structure";
import type { BidOffer, ForwardGrowthRule, MarginRule, PayoffAnchor, PositionType, RateCapRule, RoundingDirection, StrikeSide, Underlying } from "@/lib/engine/types";
import { parseExpiryPaste, parsePositionPaste } from "@/lib/inputs/bulk";
import { underlyingName, type DeskInputs, type DeskPosition, type DeskRow } from "@/lib/inputs/draft";
import {
  addPosition,
  addRow,
  draftCurve,
  draftStart,
  couponRow,
  draftUnits,
  payoffDigest,
  rowPays,
  positionsFromDraft,
  removePosition,
  moveRowUp,
  removeRow,
  setPosition,
  setRow,
  setRowKind,
  type RowKind,
} from "@/lib/inputs/positions";
import { HEDGE_RULE_TEXT, LEVEL_FIELD, QUOTE_UNDERLYING, UNDERLYINGS } from "@/lib/underlyings";
import { correctExpiryDate, correctNumber, correctSide, correctValuationDate } from "@/lib/validation/corrections";
import { VOLATILITY_SOURCE_LABEL, volatilityStatusText } from "@/lib/volatility-source";
import { INPUT_SECTIONS, unlockedSteps } from "@/lib/validation/inputRules";
import { fmtIstTime, fmtNumber, fmtPercent } from "@/lib/format";
import { cn } from "@/lib/cn";

// ------------------------------------------------------------------ shared pieces

/** Inline error for a field: invalid values at once, empty fields after a run attempt. */
function useFieldError() {
  const { visibleErrors } = useFieldErrors();
  return (field: string) => visibleErrors.find((e) => e.field === field)?.message ?? null;
}

/**
 * A numbered input group across the full width, its header one line: step, title, a short rule, then the actions and the
 * card's one status chip at the top right. Until the steps before it are complete it collapses to that header.
 */
function Group({ step, icon: Icon, rule, actions, status, children, open }: { step: number; icon: LucideIcon; rule?: ReactNode; actions?: ReactNode; status?: ReactNode; children: ReactNode; open: number }) {
  const locked = step > open;
  return (
    <section id={`group-${step}`} data-testid={`group-${step}`} data-locked={locked || undefined} tabIndex={locked ? -1 : undefined} className={cn("inputs-card glass", `inputs-card-${step}`)}>
      <header className="inputs-card-head">
        {/* The step's "i" sits in the heading's line; the heading is named by its title alone. */}
        <h2 className="flex min-w-0 items-center gap-2 font-ui text-h2 font-bold text-ink" aria-labelledby={`group-${step}-title`}>
          <span className="inputs-step" aria-hidden>
            {step}
          </span>
          <Icon className="icon-sm shrink-0 text-gold" aria-hidden />
          <span className="min-w-0" id={`group-${step}-title`}>
            {INPUT_SECTIONS[step - 1]}
          </span>
          <InfoPopover step={step} name={INPUT_SECTIONS[step - 1]!} testId={`info-group-${step}`} />
        </h2>
        {locked ? (
          <span className="hs-chip hs-chip-maroon ml-auto" data-testid={`group-${step}-locked`}>
            Complete Step {open} First
          </span>
        ) : (
          <>
            {rule}
            {actions || status ? (
              <div className="inputs-card-actions">
                {actions}
                {status}
              </div>
            ) : null}
          </>
        )}
      </header>
      <div className="inputs-card-body" hidden={locked} inert={locked}>
        {children}
      </div>
    </section>
  );
}

function StatusTag({ edited, label = "Calculated", testId }: { edited: boolean; label?: string; testId: string }) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 font-ui text-caption font-bold leading-5",
        edited ? "border-amber-400/50 text-amber-900" : "border-emerald-400/50 text-emerald-800",
      )}
    >
      {edited ? "Edited" : label}
    </span>
  );
}

function ResetIcon({ onClick, label, testId }: { onClick: () => void; label: string; testId?: string }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} data-testid={testId} className="glass-control inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
      <RotateCcw className="icon-sm" aria-hidden />
    </button>
  );
}

/** A button that pulses its icon while working and shows a tick once done. Without an icon it is a plain text button. */
function FetchButton({ onClick, loading, label, busyLabel, doneLabel, icon: Icon, testId }: { onClick: () => Promise<number | null>; loading: boolean; label: string; busyLabel: string; doneLabel: string; icon?: LucideIcon; testId: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone(false), 2_000);
    return () => window.clearTimeout(id);
  }, [done]);
  return (
    <button
      type="button"
      data-testid={testId}
      disabled={loading}
      className={cn("btn-animated btn-motion btn-compact inline-flex shrink-0 items-center justify-center gap-2", Icon ? "btn-accent" : "btn-ghost w-full")}
      onClick={async () => {
        if ((await onClick()) != null) setDone(true);
      }}
    >
      <span className="relative z-10 inline-flex items-center gap-2">
        {done && Icon ? <Check className="icon-sm" data-testid={`${testId}-done`} aria-hidden /> : Icon ? <Icon className={cn("icon-sm", loading && "animate-pulse")} aria-hidden /> : null}
        {loading ? busyLabel : done ? doneLabel : label}
      </span>
    </button>
  );
}

/** A number field bound to one input key, corrected by its rules. */
function KeyNumber({ k, kind, digits, suffix, eg }: { k: keyof DeskInputs; kind?: "number" | "percent" | "integer"; digits?: number; suffix?: string; eg: string }) {
  const { inputs, setInputs } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  return (
    <NumberInput
      kind={kind}
      digits={digits}
      suffix={suffix}
      value={inputs[k] as number}
      onChange={(v) => setInputs({ [k]: v } as Partial<DeskInputs>)}
      onBlankChange={() => setInputs({ [k]: NaN } as Partial<DeskInputs>)}
      testId={`input-${String(k)}`}
      invalid={Boolean(errorFor(String(k)))}
      placeholder={`Eg ${eg}`}
      {...fix(String(k), (v) => setInputs({ [k]: v } as Partial<DeskInputs>))}
    />
  );
}

function Num({ k, label, hint, ...rest }: { k: keyof DeskInputs & HelpKey; label: string; hint?: string; kind?: "number" | "percent" | "integer"; digits?: number; suffix?: string; eg: string }) {
  const errorFor = useFieldError();
  const { notes } = useDesk();
  return (
    <FieldRow label={label} info={k} error={errorFor(String(k))} hint={hint} note={notes[String(k)]} noteTestId={noteTestId(String(k))}>
      <KeyNumber k={k} {...rest} />
    </FieldRow>
  );
}


// ------------------------------------------------------------------ 1 Underlying And Market

function UnderlyingGroup({ open }: { open: number }) {
  const { mode, inputs, setInputs, setUnderlying, levelsLoading, refreshLevels, fetchLiveSpot, spotFetchedAt, notes, setNote, correctionContext } = useDesk();
  const { alert } = useDeskDialog();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const u = underlyingName(inputs);
  const start = Number.isFinite(inputs.spot) && Number.isFinite(inputs.startLevelUplift) ? startLevel(inputs) : NaN;
  const offset =
    Number.isFinite(inputs.startLevelOffset) && inputs.startLevelOffset !== 0
      ? `, Plus ${fmtNumber(inputs.startLevelOffset, 0)} Points ${inputs.startLevelOffsetBefore ? "Before" : "After"} Rounding`
      : "";
  const startTip = `Calculated: The Spot Plus The Start Level Uplift, Rounded ${inputs.startLevelDirection === "down" ? "Down" : "Up"} To The Next ${fmtNumber(inputs.startLevelRounding, 0)}${offset}`;
  const fetched = spotFetchedAt ? fmtIstTime(spotFetchedAt) : "-";
  return (
    <Group step={1} icon={LineChart} open={open} status={Number.isFinite(inputs.hedgeStrike) ? <StatusTag edited={!inputs.hedgeStrikeAuto} testId="hedge-strike-status" /> : null}>
      <div className="inputs-grid">
        <FieldRow label="Underlying" info="underlying" error={errorFor("underlying")}>
          <ChoiceSelect<Underlying> value={inputs.underlying} testId="input-underlying" invalid={Boolean(errorFor("underlying"))} onChange={setUnderlying} options={UNDERLYINGS.map((x) => ({ value: x, label: x }))} />
        </FieldRow>
        <FieldRow label="Valuation Date" info="valuationDate" error={errorFor("valuationDate")} note={notes.valuationDate} noteTestId={noteTestId("valuationDate")} tip={mode === "default" ? "Today In India, Or The Last Close" : "Today Or An Earlier Date"}>
          <DateInput
            label="Valuation Date"
            testId="input-valuationDate"
            invalid={Boolean(errorFor("valuationDate"))}
            value={inputs.valuationDate}
            onCommit={(typed) => {
              const c = typed ? correctValuationDate(inputs, typed, correctionContext) : null;
              setNote("valuationDate", c?.note ?? null);
              setInputs({ valuationDate: c?.value ?? typed });
            }}
            onUnreadable={() => alert("Enter a date such as 31-Oct-2026.", { variant: "error", title: "Valuation Date Reverted", fix: "The field is back to its last valid value.", onClose: () => focusField("valuationDate") })}
          />
        </FieldRow>
        <FieldRow label={`${u} Spot`} info="spot" error={errorFor("spot")} note={notes.spot} noteTestId={noteTestId("spot")}>
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <NumberInput
                value={inputs.spot}
                onChange={(v) => setInputs({ spot: v })}
                onBlankChange={() => setInputs({ spot: NaN })}
                digits={2}
                testId="input-spot"
                invalid={Boolean(errorFor("spot"))}
                placeholder={mode === "default" && levelsLoading ? "Fetching The Close" : "Eg 73,500"}
                {...fix("spot", (v) => setInputs({ spot: v ?? NaN }))}
              />
            </div>
            {mode === "blank" ? (
              <FetchButton testId="fetch-live-spot" icon={CloudDownload} label="Fetch" busyLabel="Fetching" doneLabel="Fetched" loading={levelsLoading} onClick={fetchLiveSpot} />
            ) : (
              <button
                type="button"
                className="glass-control inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                data-testid="refresh-yahoo"
                title="Refresh The Close From Yahoo"
                aria-label="Refresh The Close From Yahoo"
                onClick={async () => {
                  const lv = await refreshLevels();
                  const level = inputs.underlying ? lv?.[LEVEL_FIELD[inputs.underlying]] : undefined;
                  if (lv && level) setInputs({ spot: level, valuationDate: lv.valuationDate });
                }}
              >
                <RefreshCw className={levelsLoading ? "icon-sm animate-spin" : "icon-sm"} aria-hidden />
              </button>
            )}
          </div>
        </FieldRow>
        <FieldRow label="Hedge Strike" info="hedgeStrike" error={errorFor("hedgeStrike")} note={notes.hedgeStrike} noteTestId={noteTestId("hedgeStrike")} tip={inputs.underlying ? HEDGE_RULE_TEXT[inputs.underlying] : "Auto From Spot Once The Underlying Is Picked"}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <NumberInput
                value={inputs.hedgeStrike}
                onChange={(v) => setInputs({ hedgeStrike: v, hedgeStrikeAuto: false })}
                onBlankChange={() => setInputs({ hedgeStrike: NaN, hedgeStrikeAuto: false })}
                digits={0}
                testId="input-hedgeStrike"
                invalid={Boolean(errorFor("hedgeStrike"))}
                placeholder="Eg 77,300"
                {...fix("hedgeStrike", (v) => setInputs({ hedgeStrike: v ?? NaN, hedgeStrikeAuto: false }))}
              />
            </div>
            <Toggle
              label="Auto"
              checked={inputs.hedgeStrikeAuto}
              testId="input-hedgeStrikeAuto"
              onChange={(v) => setInputs({ hedgeStrikeAuto: v, hedgeStrike: v && inputs.underlying && Number.isFinite(inputs.spot) ? autoHedgeStrike(inputs.spot, inputs.underlying) : inputs.hedgeStrike })}
            />
          </div>
        </FieldRow>
        <FieldRow label="Start Level" info="startLevel" tip={startTip}>
          <output className="inputs-readonly inputs-num" data-testid="start-level">
            {Number.isFinite(start) ? fmtNumber(start, 0) : "-"}
          </output>
        </FieldRow>
        <FieldRow label="Fetched At" info="fetchedAt">
          <output className="inputs-readonly inputs-num" data-testid="spot-fetched-at">
            {fetched}
          </output>
        </FieldRow>
      </div>
    </Group>
  );
}

// ------------------------------------------------------------------ 2 Product Terms

const RUPEE_STRIKES: Array<{ value: "round" | "exact"; label: string }> = [
  { value: "round", label: "Whole Points" },
  { value: "exact", label: "Unrounded" },
];
const OFFSET_WHEN: Array<{ value: "after" | "before"; label: string }> = [
  { value: "after", label: "After Rounding" },
  { value: "before", label: "Before Rounding" },
];
const DIRECTIONS: Array<{ value: RoundingDirection; label: string }> = [
  { value: "up", label: "Up" },
  { value: "down", label: "Down" },
];

function ProductTermsGroup({ open }: { open: number }) {
  const { inputs, setInputs } = useDesk();
  return (
    <Group step={2} icon={ScrollText} open={open}>
      <div className="inputs-grid">
        <FieldRow label="Product Name" info="productName">
          <input
            className="hs-input h-9 w-full rounded-xl px-3 font-ui text-body"
            data-testid="input-productName"
            aria-label="Product Name"
            value={inputs.productName}
            maxLength={120}
            placeholder="Eg Structured Product"
            onChange={(e) => setInputs({ productName: e.target.value })}
          />
        </FieldRow>
        <Num k="notionalCr" label="Notional In Crore" digits={2} eg="100" />
        <Num k="tenorDays" label="Tenor In Days" kind="integer" eg="1,940" />
        <Num k="coupon" label="Coupon" kind="percent" suffix="%" eg="102.5" hint="Optional: A Spread With No Participation Takes What Is Left Of It" />
        <Num k="startLevelUplift" label="Start Level Uplift" kind="percent" suffix="%" eg="0.6" />
        <Num k="startLevelRounding" label="Start Level Rounding In Points" kind="integer" eg="100" />
        <FieldRow label="Start Level Rounds" info="startLevelDirection">
          <Segmented<RoundingDirection> label="Start Level Rounds" value={inputs.startLevelDirection} options={DIRECTIONS} testId="input-startLevelDirection" onChange={(v) => setInputs({ startLevelDirection: v })} />
        </FieldRow>
        <Num k="startLevelOffset" label="Start Level Offset In Points" kind="integer" eg="0" />
        <FieldRow label="Start Level Offset Applies" info="startLevelOffsetBefore">
          <Segmented<"after" | "before">
            label="Start Level Offset Applies"
            value={inputs.startLevelOffsetBefore ? "before" : "after"}
            options={OFFSET_WHEN}
            testId="input-startLevelOffsetBefore"
            onChange={(v) => setInputs({ startLevelOffsetBefore: v === "before" })}
          />
        </FieldRow>
        <FieldRow label="Rupee Strikes" info="roundRupeeStrikes">
          <Segmented<"round" | "exact">
            label="Rupee Strikes"
            value={inputs.roundRupeeStrikes ? "round" : "exact"}
            options={RUPEE_STRIKES}
            testId="input-roundRupeeStrikes"
            onChange={(v) => setInputs({ roundRupeeStrikes: v === "round" })}
          />
        </FieldRow>
      </div>
    </Group>
  );
}

// ------------------------------------------------------------------ 5 Payoff Terms

const ROW_KINDS: Array<{ kind: RowKind; label: string }> = [
  { kind: "spread", label: "Spread" },
  { kind: "slope", label: "Slope" },
  { kind: "step", label: "Step" },
];
const ANCHORS: Array<{ value: PayoffAnchor["kind"]; label: string }> = [
  { value: "start", label: "Return At Start Level" },
  { value: "plateau", label: "Return On The Top Plateau" },
];
/** The Payoff Terms columns and the help behind each one's "i". Range spans the row's two levels. */
const PAYOFF_COLUMNS: Array<[string, HelpKey]> = [
  ["Row", "row"],
  ["Kind", "kind"],
  ["Range", "range"],
  ["Amount", "amount"],
  ["Pays", "pays"],
];
/** What each kind of row calls its three numbers, inside each cell and in its field names. */
const ROW_NAMES: Record<RowKind, { from: string; to: string; amount: string }> = {
  spread: { from: "From", to: "To", amount: "Participation" },
  slope: { from: "From", to: "To", amount: "Slope" },
  step: { from: "At", to: "Width", amount: "Jump" },
};
const isPayoffNote = (f: string) => /^(payoffRows|positions)\./.test(f);
const isPositionNote = (f: string) => f.startsWith("positions.");

/**
 * One row cell's number, named inside the cell: From, To, At, Width, Participation, Slope or Jump. Every number is a %: levels and
 * the Width in % points of the Start Level, the Participation, Slope and Jump as % of the index's move, stored as the engine's
 * multiples (100% is 1) by the field itself.
 */
function RowNumber({
  i,
  k,
  name,
  kind,
  digits,
  blank,
  placeholder = "-",
  shown,
  nameTestId,
}: {
  i: number;
  k: string;
  name: string;
  kind?: "number" | "percent";
  digits?: number;
  /** What a cleared field holds: NaN, or null for No Limit. */
  blank?: number | null;
  placeholder?: string;
  /** A value worked out from the Coupon, shown while the field holds none of its own. */
  shown?: number;
  nameTestId?: string;
}) {
  const { inputs, setInputs } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const row = inputs.payoffRows[i]! as unknown as Record<string, number | null>;
  const field = `payoffRows.${i}.${k}`;
  const set = (v: number | null) => setInputs((prev) => ({ payoffRows: setRow(prev.payoffRows, i, { [k]: v } as Partial<DeskRow>) }));
  const value = row[k];
  return (
    <NumberInput
      value={value == null ? (shown ?? NaN) : value}
      fixed={value == null && shown != null}
      kind={kind}
      digits={digits}
      suffix="%"
      prefix={name}
      prefixTestId={nameTestId}
      ariaLabel={`Row ${i + 1} ${name === "From Coupon" ? "Participation" : name} %`}
      testId={`input-payoffRows-${i}-${k}`}
      invalid={Boolean(errorFor(field))}
      placeholder={placeholder}
      onChange={(v) => set(v)}
      onBlankChange={() => set(blank === undefined ? NaN : blank)}
      {...fix(field, (v) => set(v ?? (blank === undefined ? NaN : blank)))}
    />
  );
}

/**
 * The one line under the rows that says what the rows pay at their top and how that meets the Coupon: they match, a Spread takes
 * what the Coupon leaves, or they differ, with Fill From Coupon to give the Coupon's rest to the top Spread.
 */
function CouponLine({ reach, derived, target }: { reach: number | null; derived: number; target: number }) {
  const { inputs, setInputs, clearNotes } = useDesk();
  const coupon = inputs.coupon;
  const hasCoupon = Number.isFinite(coupon);
  const blankTarget = target >= 0 && Number.isNaN((inputs.payoffRows[target] as { participation?: number | null }).participation);
  let text: string;
  let ok = false;
  if (derived >= 0) {
    ok = hasCoupon && reach != null;
    text = hasCoupon ? `Rows Pay ${reach != null ? fmtPercent(reach) : "-"} · Coupon ${fmtPercent(coupon)}${ok ? " ✓" : ""} · Row ${derived + 1}'s Participation Is Set From The Coupon` : `Type The Coupon: Row ${derived + 1}'s Participation Is Set From It`;
  } else if (blankTarget) {
    text = `Row ${target + 1} Has No Participation Yet: Type One, Or Fill It From The Coupon`;
  } else if (reach == null) {
    text = "Fill Every Row To See What The Rows Pay";
  } else if (!hasCoupon) {
    text = `Rows Pay ${fmtPercent(reach)} · No Coupon Typed`;
  } else if (Math.abs(reach - coupon) <= 1e-9) {
    ok = true;
    text = `Rows Pay ${fmtPercent(reach)} · Coupon ${fmtPercent(coupon)} ✓`;
  } else {
    text = `Rows Pay ${fmtPercent(reach)} · Coupon ${fmtPercent(coupon)} · They Differ`;
  }
  // With no Coupon typed yet, Fill From Coupon is offered only for an empty Spread: the line then asks for the Coupon.
  const canFill = derived < 0 && target >= 0 && !ok && (hasCoupon || blankTarget);
  return (
    <div className={cn("payoff-coupon", ok ? "payoff-coupon--ok" : derived < 0 && reach != null && hasCoupon && "payoff-coupon--off")}>
      <p className="font-ui" data-testid="max-coupon" aria-live="polite">
        {text}
      </p>
      {canFill ? (
        <button
          type="button"
          className="btn-animated btn-motion btn-ghost btn-compact"
          data-testid="payoff-fill-from-coupon"
          title={`Set Row ${target + 1}'s Participation So The Rows Pay The Coupon`}
          onClick={() => {
            clearNotes(isPayoffNote);
            setInputs((prev) => ({ payoffRows: setRow(prev.payoffRows, target, { participation: null }) }));
          }}
        >
          <span className="relative z-10">Fill From Coupon</span>
        </button>
      ) : null}
    </div>
  );
}

function PayoffTermsGroup({ open }: { open: number }) {
  const { mode, inputs, setInputs, notes, clearNotes } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const rows = inputs.payoffRows;
  const curve = draftCurve(inputs);
  const summary = payoffDigest(inputs);
  const derived = rows.findIndex((r) => r.kind === "spread" && r.participation === null);
  const remove = (i: number) => {
    clearNotes(isPayoffNote);
    setInputs((prev) => ({ payoffRows: removeRow(prev.payoffRows, i) }));
  };
  return (
    <Group
      step={5}
      icon={LineChart}
      open={open}
      actions={
        <>
          {ROW_KINDS.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              className="btn-animated btn-motion btn-ghost btn-compact"
              data-testid={`payoff-add-${kind}`}
              disabled={rows.length >= MAX_PAYOFF_ROWS}
              title={rows.length >= MAX_PAYOFF_ROWS ? `At Most ${MAX_PAYOFF_ROWS} Payoff Rows` : `Add A ${label} Row`}
              onClick={() => setInputs((prev) => ({ payoffRows: addRow(prev.payoffRows, kind, mode) }))}
            >
              <span className="relative z-10 inline-flex items-center gap-1">
                <Plus className="icon-xs" aria-hidden />
                {label}
              </span>
            </button>
          ))}
          <FromPayoffButton testId="payoff-positions-from-payoff" />
        </>
      }
    >
      {rows.length ? (
        <>
          <div className="relative mt-2 min-w-0">
            <div className="desk-table-scroll inputs-table-rail" tabIndex={0} role="region" aria-label="Payoff Rows Table">
              <div className="inputs-table inputs-table--payoff" role="table" aria-label="Payoff Rows" data-testid="payoff-rows-table">
                <div className="payoff-row strike-head" role="row">
                  {PAYOFF_COLUMNS.map(([h, help]) => (
                    <span key={h} role="columnheader" aria-label={h} className={cn("inputs-col-head", h === "Range" && "payoff-range-head")}>
                      <InfoPopover field={help} name={h} testId={`info-${help}`} />
                      {h}
                    </span>
                  ))}
                </div>
                {rows.map((row, i) => {
                  const fields = row.kind === "spread" ? ["lower", "upper", "participation"] : row.kind === "slope" ? ["lower", "upper", "slope"] : ["level", "band", "size"];
                  const error = fields.map((f) => errorFor(`payoffRows.${i}.${f}`)).find(Boolean) ?? null;
                  const resolved = curve?.rows[i];
                  // A row typed in full shows what it pays before the others are in; a Spread set from the Coupon waits for the curve.
                  const pays = rowPays(resolved ?? row);
                  const names = ROW_NAMES[row.kind];
                  const fromCoupon = row.kind === "spread" && row.participation === null;
                  return (
                    <div key={i} role="row" data-testid={`payoff-row-${i}`} className={cn("payoff-row", error && "strike-row--error")}>
                      <span className="flex items-center justify-between gap-1 font-ui text-body font-bold text-ink" role="cell">
                        <span className="whitespace-nowrap">Row {i + 1}</span>
                        <button
                          type="button"
                          aria-label={`Move Row ${i + 1} Up`}
                          title={`Move Row ${i + 1} Up: The Order Does Not Change The Payoff`}
                          data-testid={`payoff-up-${i}`}
                          disabled={i === 0}
                          className="glass-control ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg disabled:opacity-40"
                          onClick={() => {
                            clearNotes(isPayoffNote);
                            setInputs((prev) => ({ payoffRows: moveRowUp(prev.payoffRows, i) }));
                          }}
                        >
                          <ArrowUp className="icon-xs" aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove Row ${i + 1}`}
                          title={`Remove Row ${i + 1}`}
                          data-testid={`payoff-remove-${i}`}
                          className="glass-control inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          onClick={() => remove(i)}
                        >
                          <X className="icon-xs" aria-hidden />
                        </button>
                      </span>
                      <span role="cell">
                        <ChoiceSelect<RowKind>
                          value={row.kind}
                          options={ROW_KINDS.map((k) => ({ value: k.kind, label: k.label }))}
                          testId={`payoff-kind-${i}`}
                          ariaLabel={`Row ${i + 1} Kind`}
                          onChange={(kind) => {
                            clearNotes(isPayoffNote);
                            setInputs((prev) => ({ payoffRows: setRowKind(prev.payoffRows, i, kind) }));
                          }}
                        />
                      </span>
                      <span role="cell">
                        <RowNumber i={i} k={row.kind === "step" ? "level" : "lower"} name={names.from} digits={4} />
                      </span>
                      <span role="cell">
                        {row.kind === "slope" ? (
                          <RowNumber i={i} k="upper" name={names.to} digits={4} blank={null} placeholder="No Limit" />
                        ) : (
                          <RowNumber i={i} k={row.kind === "step" ? "band" : "upper"} name={names.to} digits={row.kind === "step" ? 2 : 4} />
                        )}
                      </span>
                      <span role="cell">
                        {row.kind === "spread" ? (
                          // Set from the Coupon, the cell says so and shows the participation worked out; typing one makes it the row's own.
                          <RowNumber
                            i={i}
                            k="participation"
                            name={fromCoupon ? "From Coupon" : names.amount}
                            nameTestId={fromCoupon ? `payoff-${i}-participation-status` : undefined}
                            kind="percent"
                            digits={2}
                            blank={NaN}
                            shown={fromCoupon && resolved?.kind === "spread" && Number.isFinite(resolved.participation) ? resolved.participation : undefined}
                          />
                        ) : (
                          <RowNumber i={i} k={row.kind === "slope" ? "slope" : "size"} name={names.amount} kind="percent" digits={2} />
                        )}
                      </span>
                      <output className="inputs-readonly inputs-num" role="cell" data-testid={`payoff-pays-${i}`}>
                        {row.kind === "slope" && row.upper === null ? "No Limit" : Number.isFinite(pays) ? fmtPercent(pays, 3) : "-"}
                      </output>
                      {fields.map((f) => (
                        <FieldNote key={f} note={notes[`payoffRows.${i}.${f}`]} testId={noteTestId(`payoffRows.${i}.${f}`)} className="strike-row-note" />
                      ))}
                      {error ? (
                        <p className="hs-error strike-row-error" role="alert" data-testid={`payoff-error-${i}`}>
                          {error}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          {/* Outside the table's box, so the sideways fade stays the table's height. */}
          <CouponLine reach={summary.reach} derived={derived} target={couponRow(rows)} />
        </>
      ) : (
        <p className="inputs-slim-row mt-2" data-testid="payoff-empty">
          No Payoff Rows: The Option Positions Are The Product, Each With Its Quantity Typed
        </p>
      )}
      <div className="inputs-grid mt-2">
        <FieldRow label="Payoff Anchor" info="payoffAnchor">
          <ChoiceSelect<PayoffAnchor["kind"]>
            value={inputs.payoffAnchor.kind}
            options={ANCHORS}
            testId="input-payoffAnchor-kind"
            ariaLabel="Payoff Anchor"
            onChange={(kind) => setInputs((prev) => ({ payoffAnchor: { ...prev.payoffAnchor, kind } }))}
          />
        </FieldRow>
        <FieldRow label={inputs.payoffAnchor.kind === "plateau" ? "Return On The Top Plateau" : "Return At Start Level"} info="anchorValue" error={errorFor("payoffAnchor.value")} note={notes["payoffAnchor.value"]} noteTestId={noteTestId("payoffAnchor.value")}>
          <NumberInput
            kind="percent"
            value={inputs.payoffAnchor.value}
            suffix="%"
            testId="input-payoffAnchor-value"
            invalid={Boolean(errorFor("payoffAnchor.value"))}
            placeholder="Eg 0"
            onChange={(value) => setInputs((prev) => ({ payoffAnchor: { ...prev.payoffAnchor, value } }))}
            onBlankChange={() => setInputs((prev) => ({ payoffAnchor: { ...prev.payoffAnchor, value: NaN } }))}
            {...fix("payoffAnchor.value", (v) => setInputs((prev) => ({ payoffAnchor: { ...prev.payoffAnchor, value: v ?? NaN } })))}
          />
        </FieldRow>
        <FieldRow label="Cash Part" info="cashPart">
          <output className="inputs-readonly inputs-num" data-testid="payoff-cash">
            {summary.cash != null ? fmtPercent(summary.cash) : "-"}
          </output>
        </FieldRow>
        <FieldRow label="Return Range" info="returnRange">
          <output className="inputs-readonly inputs-num" data-testid="payoff-range">
            {summary.max != null && summary.min != null ? `${fmtPercent(summary.max)} · ${fmtPercent(summary.min)}` : summary.min != null ? `No Limit · ${fmtPercent(summary.min)}` : "-"}
          </output>
        </FieldRow>
        <FieldRow label="Protection" info="protection">
          <output className="inputs-readonly inputs-num" data-testid="payoff-protection">
            {summary.protection != null ? fmtPercent(summary.protection) : "-"}
          </output>
        </FieldRow>
        <FieldRow label="Level Of A 100% Loss" info="lossLevel">
          <output className="inputs-readonly inputs-num" data-testid="payoff-loss-level">
            {summary.lossLevel != null ? `${fmtNumber(summary.lossLevel, 2)}%` : "Never"}
          </output>
        </FieldRow>
      </div>
      <p className="hint mt-2 font-ui" data-testid="payoff-kinks">
        {summary.kinks.length
          ? `Kinks, Where A Position Is Needed: ${summary.kinks.map((k) => `${fmtNumber(k.level, 4)}% ${k.units < 0 ? "Sell" : "Buy"} ${fmtNumber(Math.abs(k.units), 4)} Units`).join(" · ")}`
          : "No Kinks Yet: Fill Every Row To See Where The Payoff Bends."}
      </p>
      {summary.residual != null && Math.abs(summary.residual) > 1e-9 ? (
        <p className="hs-warning mt-2 font-ui" data-testid="payoff-residual" role="status">
          {`The Positions Leave ${fmtNumber(summary.residual, 4)} Units Of Rise Above The Top Kink: Add A Call At The Top Kink Or A Futures Position`}
        </p>
      ) : null}
    </Group>
  );
}

// ------------------------------------------------------------------ 4 Option Positions

const POSITION_TYPES: Array<{ value: PositionType; label: string }> = [
  { value: "P", label: "Put" },
  { value: "C", label: "Call" },
  { value: "F", label: "Futures" },
];
const SIDES: Array<{ value: StrikeSide; label: string }> = [
  { value: "B", label: "Buy" },
  { value: "S", label: "Sell" },
];
const BID_OFFER: Array<{ value: "surface" | BidOffer; label: string }> = [
  { value: "surface", label: "Surface" },
  { value: "B", label: "Bid" },
  { value: "O", label: "Offer" },
];
/** The Option Positions columns and the help behind each one's "i". */
const POSITION_COLUMNS: Array<[string, HelpKey]> = [
  ["Position", "position"],
  ["Strike %", "strike"],
  ["Level In Points", "level"],
  ["Put, Call Or Futures", "type"],
  ["Buy Or Sell", "side"],
  ["Quantity", "quantity"],
  ["Override", "override"],
  ["Bid Or Offer", "bidOffer"],
];
const positionText = (positions: DeskPosition[]) =>
  positions
    .map((p) =>
      [
        Number.isFinite(p.percent) ? p.percent : "",
        p.type === "C" ? "Call" : p.type === "P" ? "Put" : p.type === "F" ? "Futures" : "",
        p.side === "B" ? "Buy" : p.side === "S" ? "Sell" : "",
        p.quantity != null && Number.isFinite(p.quantity) ? p.quantity : "",
      ].join("\t"),
    )
    .join("\n");

/** Positions From Payoff: one automatic Put at each kink of the rows, and a Futures position when the payoff keeps rising. */
function useFromPayoff() {
  const { inputs, setInputs, clearNotes } = useDesk();
  const { alert } = useDeskDialog();
  return () => {
    const filled = positionsFromDraft(inputs);
    if (!filled) {
      alert("Fill every payoff row first, so the kinks are known.", { variant: "warning", title: "Payoff Rows Not Complete" });
      return;
    }
    clearNotes(isPositionNote);
    setInputs({ positions: filled, legVolOverrides: {} });
  };
}

/** The Positions From Payoff button, in Option Positions and again under the rows in Payoff Terms. */
function FromPayoffButton({ testId }: { testId: string }) {
  const { inputs } = useDesk();
  const fromPayoff = useFromPayoff();
  return (
    <button type="button" className="btn-animated btn-motion btn-ghost btn-compact" data-testid={testId} disabled={!inputs.payoffRows.length} title="One Put At Each Kink, Its Quantity From The Payoff" onClick={fromPayoff}>
      <span className="relative z-10 inline-flex items-center gap-1">
        <Wand2 className="icon-xs" aria-hidden />
        Positions From Payoff
      </span>
    </button>
  );
}

function OptionPositionsGroup({ open }: { open: number }) {
  const { mode, inputs, setInputs, notes, setNote, clearNotes, correctionContext } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const reduce = useReducedMotion();
  const [bulk, setBulk] = useState(false);
  const positions = inputs.positions;
  const start = draftStart(inputs);
  const units = draftUnits(inputs);
  const set = (i: number, patch: Partial<DeskPosition>) => setInputs((prev) => ({ positions: setPosition(prev.positions, i, patch) }));
  return (
    <Group
      step={4}
      icon={Layers}
      open={open}
      rule={
        <span className="hs-chip inputs-card-rule" data-testid="positions-chip">
          {positions.length} {positions.length === 1 ? "Position" : "Positions"}
        </span>
      }
      actions={
        <>
          <button
            type="button"
            className="btn-animated btn-motion btn-ghost btn-compact"
            data-testid="positions-add"
            disabled={positions.length >= MAX_POSITIONS}
            title={positions.length >= MAX_POSITIONS ? `At Most ${MAX_POSITIONS} Positions` : "Add A Position At The End"}
            onClick={() => setInputs((prev) => ({ positions: addPosition(prev.positions, mode) }))}
          >
            <span className="relative z-10 inline-flex items-center gap-1">
              <Plus className="icon-xs" aria-hidden />
              Add Position
            </span>
          </button>
          <FromPayoffButton testId="positions-from-payoff" />
          <button type="button" className="btn-animated btn-motion btn-ghost btn-compact" data-testid="positions-bulk" onClick={() => setBulk(true)}>
            <span className="relative z-10 inline-flex items-center gap-1">
              <ClipboardPaste className="icon-xs" aria-hidden />
              Bulk Edit
            </span>
          </button>
        </>
      }
    >
      {positions.length ? (
        <div className="relative mt-2 min-w-0">
          <div className="desk-table-scroll inputs-table-rail" tabIndex={0} role="region" aria-label="Option Positions Table">
            <div className="inputs-table inputs-table--wide" role="table" aria-label="Option Positions" data-testid="positions-table">
              <div className="position-row strike-head" role="row">
                {POSITION_COLUMNS.map(([h, help]) => (
                  <span key={h} role="columnheader" aria-label={h} className="inputs-col-head">
                    <InfoPopover field={help} name={h} testId={`info-${help}`} />
                    {h}
                  </span>
                ))}
              </div>
              <AnimatePresence initial={false}>
                {positions.map((p, i) => {
                  const error = ["percent", "type", "side", "quantity"].map((f) => errorFor(`positions.${i}.${f}`)).find(Boolean) ?? null;
                  const level = Number.isFinite(start) && Number.isFinite(p.percent) ? rupeeStrike(start, p.percent, inputs.roundRupeeStrikes) : NaN;
                  const u = units?.units[i];
                  const derivedSide: StrikeSide | "" = u == null || !(Math.abs(u) > 1e-9) ? "" : u < 0 ? "S" : "B";
                  const override = p.quantity !== null;
                  const toPercent = (v: number | null) => set(i, { percent: v ?? NaN });
                  return (
                    <m.div
                      key={i}
                      role="row"
                      data-testid={`position-row-${i}`}
                      className={cn("position-row", error && "strike-row--error")}
                      initial={reduce ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduce ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                    >
                      <span className="flex items-center justify-between gap-1 font-ui text-body font-bold text-ink" role="cell">
                        <span className="whitespace-nowrap">Position {i + 1}</span>
                        <button
                          type="button"
                          aria-label={`Remove Position ${i + 1}`}
                          title={`Remove Position ${i + 1}`}
                          data-testid={`positions-remove-${i}`}
                          className="glass-control inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          onClick={() => {
                            clearNotes(isPositionNote);
                            setInputs((prev) => ({ positions: removePosition(prev.positions, i), legVolOverrides: {} }));
                          }}
                        >
                          <X className="icon-xs" aria-hidden />
                        </button>
                      </span>
                      <span role="cell">
                        <NumberInput
                          value={p.percent}
                          digits={4}
                          suffix="%"
                          ariaLabel={`Position ${i + 1} Strike %`}
                          testId={`input-positions-${i}-percent`}
                          invalid={Boolean(errorFor(`positions.${i}.percent`))}
                          placeholder="-"
                          onChange={(v) => set(i, { percent: v })}
                          onBlankChange={() => set(i, { percent: NaN })}
                          {...fix(`positions.${i}.percent`, toPercent)}
                        />
                      </span>
                      <span role="cell">
                        <NumberInput
                          value={level}
                          digits={inputs.roundRupeeStrikes ? 0 : 2}
                          disabled={!Number.isFinite(start)}
                          ariaLabel={`Position ${i + 1} Level In Points`}
                          testId={`input-positions-${i}-level`}
                          placeholder="-"
                          onChange={(v) => set(i, { percent: percentFromLevel(v, start) })}
                          {...fix(`positions.${i}.percent`, toPercent)}
                          correct={(points) => correctNumber(inputs, `positions.${i}.percent`, percentFromLevel(points, start), correctionContext)}
                        />
                      </span>
                      <span role="cell">
                        <Segmented<PositionType>
                          label={`Position ${i + 1} Put, Call Or Futures`}
                          value={p.type}
                          options={POSITION_TYPES}
                          testId={`input-positions-${i}-type`}
                          invalid={Boolean(errorFor(`positions.${i}.type`))}
                          onChange={(v) => setInputs((prev) => ({ positions: setPosition(prev.positions, i, { type: v }), legVolOverrides: {} }))}
                        />
                      </span>
                      <span className="flex items-center gap-1" role="cell">
                        <span className="min-w-0 flex-1">
                          <Segmented<StrikeSide>
                            label={`Position ${i + 1} Buy Or Sell`}
                            value={p.side || derivedSide}
                            options={SIDES}
                            testId={`input-positions-${i}-side`}
                            invalid={Boolean(errorFor(`positions.${i}.side`))}
                            onChange={(v) => {
                              const c = correctSide(inputs, i, v);
                              setNote(`positions.${i}.side`, c?.note ?? null);
                              set(i, { side: c?.value ?? v });
                            }}
                          />
                        </span>
                        {p.side && !override ? (
                          <ResetIcon label="Follow The Payoff" testId={`positions-${i}-side-reset`} onClick={() => set(i, { side: "" })} />
                        ) : null}
                      </span>
                      <span role="cell">
                        {override ? (
                          <NumberInput
                            value={p.quantity ?? NaN}
                            digits={4}
                            ariaLabel={`Position ${i + 1} Quantity`}
                            testId={`input-positions-${i}-quantity`}
                            invalid={Boolean(errorFor(`positions.${i}.quantity`))}
                            placeholder="-"
                            onChange={(v) => set(i, { quantity: v })}
                            onBlankChange={() => set(i, { quantity: NaN })}
                            {...fix(`positions.${i}.quantity`, (v) => set(i, { quantity: v ?? NaN }))}
                          />
                        ) : (
                          <output className="inputs-readonly inputs-num" aria-label={`Position ${i + 1} Quantity`} data-testid={`input-positions-${i}-quantity`}>
                            {u != null && Number.isFinite(u) ? fmtNumber(Math.abs(u), 4) : "-"}
                          </output>
                        )}
                      </span>
                      <span role="cell">
                        <Toggle
                          label={override ? "Typed" : "Auto"}
                          checked={override}
                          testId={`input-positions-${i}-override`}
                          onChange={(on) =>
                            set(
                              i,
                              on
                                ? { quantity: u != null && Math.abs(u) > 1e-9 ? +Math.abs(u).toFixed(6) : 1, side: p.side || derivedSide || "B" }
                                : { quantity: null },
                            )
                          }
                        />
                      </span>
                      <span role="cell">
                        <ChoiceSelect<"surface" | BidOffer>
                          value={p.bidOffer ?? "surface"}
                          options={BID_OFFER}
                          testId={`input-positions-${i}-bidOffer`}
                          ariaLabel={`Position ${i + 1} Bid Or Offer`}
                          onChange={(v) => set(i, { bidOffer: v === "surface" ? undefined : v })}
                        />
                      </span>
                      <FieldNote note={notes[`positions.${i}.percent`]} testId={noteTestId(`positions.${i}.percent`)} className="strike-row-note" />
                      <FieldNote note={notes[`positions.${i}.side`]} testId={noteTestId(`positions.${i}.side`)} className="strike-row-note" />
                      <FieldNote note={notes[`positions.${i}.quantity`]} testId={noteTestId(`positions.${i}.quantity`)} className="strike-row-note" />
                      {error ? (
                        <p className="hs-error strike-row-error" role="alert" data-testid={`position-error-${i}`}>
                          {error}
                        </p>
                      ) : null}
                    </m.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </div>
      ) : (
        <p className="inputs-slim-row mt-2" data-testid="positions-empty">
          Add A Position, Or Fill The Payoff Terms Below And Press Positions From Payoff
        </p>
      )}
      {errorFor("positionCount") ? (
        <p className="hs-error mt-2" role="alert" data-testid="positions-error">
          {errorFor("positionCount")}
        </p>
      ) : null}
      <p className="hint mt-2 font-ui" data-testid="positions-rule">
        Each position&apos;s quantity follows the payoff: the change in its slope across the strike, measured on the rupee strikes. Override types it, Buy Or Sell giving its sign. Any Put, Call or Futures, bought or sold, at any strike.
      </p>
      <BulkEditDialog<DeskPosition>
        open={bulk}
        title="Bulk Edit Positions"
        hint={`Paste 1 to ${MAX_POSITIONS} positions from a sheet, in any order: Level %, then Put, Call or Futures, then Buy or Sell, then the Quantity in units, 1 for one unit per Start Level of notional. Leave Buy Or Sell and the Quantity out to follow the payoff.`}
        placeholder={"137\tPut\tSell\n127\tPut\n125\tPut\tBuy\t1"}
        initialText={positionText(positions)}
        columns={["Level %", "Type", "Buy Or Sell", "Quantity In Units"]}
        parse={parsePositionPaste}
        render={(p) => [`${p.percent}%`, p.type === "C" ? "Call" : p.type === "F" ? "Futures" : "Put", p.side === "B" ? "Buy" : p.side === "S" ? "Sell" : "Follows Payoff", p.quantity == null ? "Follows Payoff" : fmtNumber(p.quantity, 4)]}
        onApply={(rows) => {
          clearNotes(isPositionNote);
          setInputs({ positions: rows, legVolOverrides: {} });
        }}
        onClose={() => setBulk(false)}
        testId="bulk-positions"
      />
    </Group>
  );
}

// ------------------------------------------------------------------ 3 Observation Expiries

/**
 * One expiry date. It commits on leaving the field: the date moves to its month's last expiry weekday, then into its place
 * after the one before and before the one after, and the note says where it went. Text that is no date reverts with a popup.
 */
function ExpiryField({ i, hedge }: { i: number; hedge: boolean }) {
  const { inputs, setInputs, setNote } = useDesk();
  const { alert } = useDeskDialog();
  const errorFor = useFieldError();
  const revert = (message: string, label: string) =>
    alert(message, { variant: "error", title: `${label} Reverted`, fix: "The field is back to its last valid value.", onClose: () => focusField(`expiryDates.${i}`) });
  const commit = (typed: string) => {
    const c = typed ? correctExpiryDate(inputs, i, typed) : { value: "", note: "" };
    setNote(`expiryDates.${i}`, c.note || null);
    setInputs((prev) => ({ expiryDates: Object.assign([...prev.expiryDates], { [i]: c.value }) }));
  };
  return (
    <DateInput
      label={`Expiry ${i + 1}`}
      testId={`input-expiryDates-${i}`}
      ariaLabel={`Expiry ${i + 1}${hedge ? " · Observation And Hedge Option Expiry" : ""}`}
      invalid={Boolean(errorFor(`expiryDates.${i}`))}
      value={inputs.expiryDates[i] ?? ""}
      onCommit={commit}
      onUnreadable={() => revert("Enter a date such as 31-Oct-2026.", `Expiry ${i + 1}`)}
    />
  );
}

function ExpiriesGroup({ open }: { open: number }) {
  const { inputs, setInputs, notes, clearNotes } = useDesk();
  const errorFor = useFieldError();
  const [bulk, setBulk] = useState(false);
  const clearExpiryNotes = (from = 0) => clearNotes((f) => f.startsWith("expiryDates.") && Number(f.split(".")[1]) >= from);
  const count = Number.isInteger(inputs.expiryCount) ? inputs.expiryCount : 0;
  const hedgeIndex = inputs.hedgeExpiryIndex ?? medianExpiryIndex(count);
  const u = inputs.underlying;
  const first = inputs.expiryDates[0];

  const setCount = (next: number) => {
    clearExpiryNotes(next);
    setInputs((prev) => {
      const dates = resizeList(prev.expiryDates, next, "");
      // New rows continue from the last filled date: monthly when the two before are a month apart, otherwise quarterly.
      for (let i = 1; i < next; i++) {
        const before = dates[i - 1];
        if (!dates[i] && prev.underlying && before && isValidYmd(before)) dates[i] = expiriesEvery(continuationMonths(dates[i - 2], before), before, 2, prev.underlying)[1]!;
      }
      return { expiryCount: next, expiryDates: dates, hedgeExpiryIndex: prev.hedgeExpiryIndex != null && prev.hedgeExpiryIndex < next ? prev.hedgeExpiryIndex : null };
    });
  };

  const parse = useCallback((text: string) => parseExpiryPaste(text, { valuationDate: inputs.valuationDate, underlying: u || QUOTE_UNDERLYING }), [inputs.valuationDate, u]);

  return (
    <Group
      step={3}
      icon={CalendarClock}
      open={open}
      rule={
        <span className="hs-chip inputs-card-rule" data-testid="expiry-weekday">
          {u ? `Last ${WEEKDAY_NAMES[EXPIRY_WEEKDAY[u]]} Of The Month` : "-"}
        </span>
      }
      actions={
        <>
          <button
            type="button"
            className="btn-animated btn-motion btn-ghost btn-compact"
            data-testid="expiries-monthly"
            disabled={!u || !count || !isValidYmd(first)}
            title="Every Expiry One Month After The One Before"
            onClick={() => {
              if (!u || !first) return;
              clearExpiryNotes();
              setInputs({ expiryDates: expiriesEvery(1, first, count, u) });
            }}
          >
            <span className="relative z-10">Monthly From First Expiry</span>
          </button>
          <button
            type="button"
            className="btn-animated btn-motion btn-ghost btn-compact"
            data-testid="expiries-quarterly"
            disabled={!u || !count || !isValidYmd(first)}
            title="Every Expiry Three Months After The One Before"
            onClick={() => {
              if (!u || !first) return;
              clearExpiryNotes();
              setInputs({ expiryDates: quarterlyExpiries(first, count, u) });
            }}
          >
            <span className="relative z-10">Quarterly From First Expiry</span>
          </button>
          <button type="button" className="btn-animated btn-motion btn-ghost btn-compact" data-testid="expiries-bulk" disabled={!u} onClick={() => setBulk(true)}>
            <span className="relative z-10 inline-flex items-center gap-1">
              <ClipboardPaste className="icon-xs" aria-hidden />
              Bulk Edit
            </span>
          </button>
        </>
      }
    >
      <div className="inputs-grid">
        <FieldRow label="Number Of Expiry Dates" info="expiryCount" error={errorFor("expiryCount")}>
          <CountPicker label="Number Of Expiry Dates" value={inputs.expiryCount} min={MIN_EXPIRIES} max={MAX_EXPIRIES} onChange={setCount} testId="input-expiryCount" invalid={Boolean(errorFor("expiryCount"))} />
        </FieldRow>
        {count ? (
          <FieldRow label="Hedge Option Expiry" info="hedgeExpiryIndex" tip="The Median Expiry Unless Picked">
            <select
              className="glass-select h-9 w-full rounded-xl px-3 font-ui text-body"
              value={inputs.hedgeExpiryIndex ?? "median"}
              data-testid="input-hedgeExpiryIndex"
              aria-label="Hedge Option Expiry"
              onChange={(e) => setInputs({ hedgeExpiryIndex: e.target.value === "median" ? null : Number(e.target.value) })}
            >
              <option value="median">Median · Expiry {medianExpiryIndex(count) + 1}</option>
              {Array.from({ length: count }, (_, i) => (
                <option key={i} value={i}>
                  Expiry {i + 1} · {formatDate(inputs.expiryDates[i])}
                </option>
              ))}
            </select>
          </FieldRow>
        ) : null}
      </div>
      {count ? (
        // Every card the same size with the same Observation chip; the hedge expiry is framed and named on its top edge, so it
        // takes no room inside the card. A snapping note sits under the chip.
        <div className="expiry-grid mt-2">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className={cn("expiry-card", i === hedgeIndex && "expiry-card-hedge")} data-testid={`expiry-card-${i}`}>
              {i === hedgeIndex ? (
                <span className="expiry-hedge-badge" data-testid="expiry-hedge-badge">
                  Hedge Option Expiry
                </span>
              ) : null}
              <FieldRow label={`Expiry ${i + 1}`} info="expiryDate" infoTestId={`info-expiryDate-${i}`} error={errorFor(`expiryDates.${i}`)}>
                <ExpiryField i={i} hedge={i === hedgeIndex} />
              </FieldRow>
              <span className="hs-chip expiry-role" data-testid={`expiry-role-${i}`} title={i === hedgeIndex ? "Observation And Hedge Option Expiry" : undefined}>
                Observation
              </span>
              {notes[`expiryDates.${i}`] ? (
                <span className="hint font-ui" data-testid={`expiry-note-${i}`} aria-live="polite">
                  {notes[`expiryDates.${i}`]}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="inputs-slim-row mt-2" data-testid="expiries-empty">
          Select Number Of Expiry Dates
        </p>
      )}
      <BulkEditDialog<string>
        open={bulk}
        title="Bulk Edit Expiries"
        hint={`Paste 1 to ${MAX_EXPIRIES} dates from a sheet, one per line or per cell. Each moves to the last expiry day of its month.`}
        placeholder={"25-Apr-2030\n25-Jul-2030\n31-Oct-2030"}
        initialText={inputs.expiryDates.slice(0, count).filter(Boolean).map(formatDate).join("\n")}
        columns={["Expiry"]}
        parse={parse}
        render={(d) => [formatDate(d)]}
        onApply={(dates) => {
          clearExpiryNotes();
          setInputs((prev) => ({ expiryCount: dates.length, expiryDates: dates, hedgeExpiryIndex: prev.hedgeExpiryIndex != null && prev.hedgeExpiryIndex < dates.length ? prev.hedgeExpiryIndex : null }));
        }}
        onClose={() => setBulk(false)}
        testId="bulk-expiries"
      />
    </Group>
  );
}

// ------------------------------------------------------------------ 6 Rates

function RatesGroup({ open }: { open: number }) {
  const { inputs, setInputs, market, notes } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const linked = linkedPremiumRate(market, inputs.valuationDate);
  const fsr = forwardSellRateForMonth(market.surface.pricingParams, inputs.valuationDate);
  const tip = Number.isFinite(linked)
    ? `Auto: This Month's Forward Sell Rate ${fmtPercent(fsr)} Plus The Premium Rate Spread ${fmtPercent(market.params.premiumRateSpread)}`
    : "Auto From The Forward Sell Rate Once The Valuation Date Is In";
  const typed = (v: number) => setInputs({ premiumRate: v, premiumRateAuto: false });
  return (
    <Group step={6} icon={Percent} open={open} status={Number.isFinite(inputs.premiumRate) ? <StatusTag edited={!inputs.premiumRateAuto} testId="premium-rate-status" /> : null}>
      <div className="inputs-grid">
        <Num k="nbfcRate" label="NBFC Rate" kind="percent" suffix="%" eg="8" />
        <FieldRow label="Premium Growth Rate" info="premiumRate" error={errorFor("premiumRate")} note={notes.premiumRate} noteTestId={noteTestId("premiumRate")} tip={tip}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <NumberInput
                kind="percent"
                suffix="%"
                value={inputs.premiumRate}
                onChange={typed}
                onBlankChange={() => setInputs({ premiumRate: NaN, premiumRateAuto: false })}
                testId="input-premiumRate"
                invalid={Boolean(errorFor("premiumRate"))}
                placeholder="Eg 7.6"
                {...fix("premiumRate", (v) => setInputs({ premiumRate: v ?? NaN, premiumRateAuto: false }))}
              />
            </div>
            <Toggle
              label="Auto"
              checked={inputs.premiumRateAuto}
              testId="input-premiumRateAuto"
              onChange={(v) => setInputs({ premiumRateAuto: v, premiumRate: v && Number.isFinite(linked) ? linked : inputs.premiumRate })}
            />
          </div>
        </FieldRow>
        <Num k="marginGrowthRate" label="Margin Growth Rate" kind="percent" suffix="%" eg="6.58" />
      </div>
    </Group>
  );
}

// ------------------------------------------------------------------ 7 Volatility

/**
 * Where the volatility came from, under the fields: NSE FOVOLT, or the FOVOLT rule on the Yahoo closes when the file
 * could not be read, with its date; the fetch under way; or why both failed.
 */
function volSourceNote(underlying: DeskInputs["underlying"], status: DailyVolStatus): string {
  if (!underlying) return "-";
  if (status.loading) return "Fetching NSE FOVOLT";
  if (status.error) return status.error;
  return status.source && status.fileDate ? `${VOLATILITY_SOURCE_LABEL[status.source]} · ${formatDate(status.fileDate)}` : "-";
}

/** Daily and annual volatility, fetched for the underlying and the valuation date, and editable. */
function VolatilityGroup({ open }: { open: number }) {
  const { inputs, setInputs, dailyVolStatus, notes } = useDesk();
  const errorFor = useFieldError();
  const fix = useCorrect();
  const u = underlyingName(inputs);
  const edited = inputs.dailyVolSource !== "calculated";
  const shown = Number.isFinite(inputs.dailyVol);
  return (
    <Group step={7} icon={Gauge} open={open} status={shown ? <StatusTag edited={edited} label={volatilityStatusText(dailyVolStatus.source)} testId="daily-vol-status" /> : null}>
      <div className="inputs-grid">
        <FieldRow label={`${u} Daily Volatility`} info="dailyVol" error={errorFor("dailyVol")} note={notes.dailyVol} noteTestId={noteTestId("dailyVol")}>
          <NumberInput
            kind="percent"
            digits={3}
            value={inputs.dailyVol}
            onChange={(v) => setInputs({ dailyVol: v, dailyVolSource: "overridden" })}
            onBlankChange={() => setInputs({ dailyVol: NaN, dailyVolSource: "overridden" })}
            suffix="%"
            testId="input-dailyVol"
            invalid={Boolean(errorFor("dailyVol"))}
            placeholder="Eg 0.88"
            {...fix("dailyVol", (v) => setInputs({ dailyVol: v ?? NaN, dailyVolSource: "overridden" }))}
          />
        </FieldRow>
        <FieldRow label={`${u} Annual Volatility`} info="annualVol" note={notes.annualVol} noteTestId={noteTestId("annualVol")}>
          <NumberInput
            kind="percent"
            digits={3}
            value={annualVolFromDaily(inputs.dailyVol)}
            onChange={(v) => setInputs({ dailyVol: dailyVolFromAnnual(v), dailyVolSource: "overridden" })}
            onBlankChange={() => setInputs({ dailyVol: NaN, dailyVolSource: "overridden" })}
            suffix="%"
            {...fix("annualVol", (v) => setInputs({ dailyVol: v == null ? NaN : dailyVolFromAnnual(v), dailyVolSource: "overridden" }))}
            testId="input-annualVol"
            placeholder="Eg 16.9"
          />
        </FieldRow>
      </div>
      <p className="hint mt-2 font-ui" data-testid="vol-rule">
        Annual Equals Daily Times The Square Root Of 365 · <span data-testid="vol-source-note">{volSourceNote(inputs.underlying, dailyVolStatus)}</span>
      </p>
    </Group>
  );
}

// ------------------------------------------------------------------ 8 Margin And Desk Terms

const MARGIN_RULES: Array<{ value: MarginRule; label: string }> = [
  { value: "mtmZeroRow", label: "MTM 0% Row" },
  { value: "deltaNotional", label: "Delta × Spot × Rate" },
  { value: "fixedShare", label: "Fixed % Of Notional" },
  { value: "asCost", label: "As A Cost" },
];
const GROWTH_RULES: Array<{ value: ForwardGrowthRule; label: string }> = [
  { value: "valuationMonth", label: "Valuation Month Fwd Sell Rate" },
  { value: "perExpiry", label: "Per Expiry, As Day 1 O26" },
  { value: "expiryRate", label: "Per Expiry Fwd Sell Rate" },
];
const CAP_RULES: Array<{ value: RateCapRule; label: string }> = [
  { value: "lastCurvePoint", label: "Last Curve Point" },
  { value: "buyingCapPlus", label: "Buying Cap + 0.5%" },
];

function DeskTermsGroup({ open }: { open: number }) {
  const { inputs, setInputs } = useDesk();
  const rule = inputs.marginRule;
  return (
    <Group step={8} icon={Coins} open={open}>
      <div className="inputs-grid">
        <Num k="transactionCost" label="Transaction Cost" kind="percent" suffix="%" eg="2.25" />
        <Num k="issuanceCost" label="Issuance Cost" kind="percent" suffix="%" eg="0.13" />
        <Num k="marginCost" label="Margin Cost" kind="percent" suffix="%" eg="0" hint={rule === "asCost" ? "Not Used: As A Cost Works The Margin's Cost Out From The Book" : undefined} />
        <Num k="exposureMargin" label="Exposure Margin" kind="percent" suffix="%" eg="5" />
        <Num k="futuresMargin" label="Futures Margin" kind="percent" suffix="%" eg="20" />
        <Num k="exchangeForwardRate" label="Exchange Forward Rate" kind="percent" suffix="%" eg="3.48" />
        <Num k="exchangeDiscountRate" label="Exchange Discount Rate" kind="percent" suffix="%" eg="3.48" />
        <Num k="stressedForwardRate" label="Stressed Forward Rate" kind="percent" suffix="%" eg="3.48" />
        <Num k="stressedDiscountRate" label="Stressed Discount Rate" kind="percent" suffix="%" eg="3.48" />
        <Num k="stressSigmas" label="Shock Sigmas" digits={0} eg="6" />
        <Num k="stressDays" label="Shock Days" kind="integer" eg="2" />
        <Num k="stressVolMultiplier" label="Volatility Multiplier" digits={2} eg="1.25" />
        <FieldRow label="Margin Rule" info="marginRule">
          <ChoiceSelect<MarginRule> value={rule} options={MARGIN_RULES} testId="input-marginRule" ariaLabel="Margin Rule" onChange={(v) => setInputs({ marginRule: v })} />
        </FieldRow>
        {rule === "deltaNotional" || rule === "fixedShare" ? (
          <Num k="marginRate" label={rule === "fixedShare" ? "Margin Share Of Notional" : "Margin Rate"} kind="percent" suffix="%" eg="30" />
        ) : null}
        {rule === "asCost" ? (
          <>
            <Num k="marginFundingRate" label="Funding Rate" kind="percent" suffix="%" eg="3" />
            <Num k="marginOutstandingRatio" label="Outstanding Ratio" digits={4} eg="0.2264" hint="Outstanding Margin Over Outstanding Structured Products" />
          </>
        ) : null}
        <FieldRow label="Forward Growth Rule" info="forwardGrowthRule">
          <ChoiceSelect<ForwardGrowthRule> value={inputs.forwardGrowthRule} options={GROWTH_RULES} testId="input-forwardGrowthRule" ariaLabel="Forward Growth Rule" onChange={(v) => setInputs({ forwardGrowthRule: v })} />
        </FieldRow>
        <FieldRow label="Rate Cap While Selling Forward" info="rateCapRule">
          <ChoiceSelect<RateCapRule> value={inputs.rateCapRule} options={CAP_RULES} testId="input-rateCapRule" ariaLabel="Rate Cap While Selling Forward" onChange={(v) => setInputs({ rateCapRule: v })} />
        </FieldRow>
      </div>
    </Group>
  );
}

// ------------------------------------------------------------------ the page body

/** The eight numbered groups in fill order. A group opens once every field of the steps it depends on is filled. */
export function InputGroups() {
  const { fieldErrors } = useFieldErrors();
  const open = unlockedSteps(fieldErrors);
  return (
    <div className="inputs-layout">
      <UnderlyingGroup open={open} />
      <ProductTermsGroup open={open} />
      <ExpiriesGroup open={open} />
      <OptionPositionsGroup open={open} />
      <PayoffTermsGroup open={open} />
      <RatesGroup open={open} />
      <VolatilityGroup open={open} />
      <DeskTermsGroup open={open} />
    </div>
  );
}
