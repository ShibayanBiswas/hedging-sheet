"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useDeskDialog } from "@/lib/context/desk-dialog-provider";
import { autoHedgeStrike, defaultExpiryDates, defaultInputs, seedMarketData } from "@/lib/engine/defaults";
import { istTodayYmd, isValidYmd } from "@/lib/engine/dates";
import { priceBook } from "@/lib/engine/run-engine";
import { deriveInputs } from "@/lib/inputs/derive";
import type { HedgingFailure, HedgingResult, MarketData, PricingParams, Underlying, VolSurface } from "@/lib/engine/types";
import { forwardMarket, normalizeVolSurface } from "@/lib/engine/vol-surface";
import { blankInputs, isPriceable, type DeskInputs, type InputMode } from "@/lib/inputs/draft";
import { splitKeys } from "@/lib/inputs/run-keys";
import type { CorrectionContext } from "@/lib/validation/corrections";
import { fieldSection, fieldTestId, groupBySection, INPUT_SECTIONS, validateDeskInputs, type FieldError } from "@/lib/validation/inputRules";
import type { MarketLevels } from "@/lib/market-data";
import { traceEnabled, tracePipeline } from "@/lib/trace";
import { LEVEL_FIELD } from "@/lib/underlyings";
import type { VolatilitySource } from "@/lib/volatility-source";

type InputsPatch = Partial<DeskInputs> | ((prev: DeskInputs) => Partial<DeskInputs>);

export const SIMULATION_STEPS = ["Fetching Market Data", "Pricing Legs", "Solving Inbuilt", "Building Stress Grid"] as const;

export type SimulationState = { running: boolean; step: number };

export type LastRun = { result: HedgingResult; market: MarketData; inputsKey: string; overridesKey: string; marketVersion: number; at: string };

/**
 * The last volatility fetch for the underlying and valuation date on the page: where it came from, NSE FOVOLT or the
 * FOVOLT rule on the Yahoo closes, and that file's or close's date; or why both failed.
 */
export type DailyVolStatus = { loading: boolean; error: string | null; source: VolatilitySource | null; fileDate: string | null };

export type DeskContextValue = {
  mode: InputMode;
  /** Asks to confirm, then clears the inputs and the last run. */
  requestMode: (next: InputMode) => void;
  inputs: DeskInputs;
  setInputs: (patch: InputsPatch) => void;
  /** Back to the start state of the current mode. */
  resetInputs: () => void;
  setUnderlying: (underlying: Underlying) => void;
  levels: MarketLevels | null;
  levelsLoading: boolean;
  refreshLevels: () => Promise<MarketLevels | null>;
  /** Fills only the spot of the chosen underlying. */
  fetchLiveSpot: () => Promise<number | null>;
  /** When the spot on the page was fetched; null once it is typed instead. */
  spotFetchedAt: string | null;
  /** The daily volatility fills itself from the underlying and the valuation date; this is how that fetch went. */
  dailyVolStatus: DailyVolStatus;
  market: MarketData;
  datasetSource: string;
  datasetLoading: boolean;
  /** When the surface and parameters last arrived from the server. */
  datasetFetchedAt: string | null;
  /** Why the last load failed; the built in surface is shown meanwhile. */
  datasetError: string | null;
  refreshDataset: () => Promise<MarketData | null>;
  applyMarket: (next: { surface?: VolSurface; params?: PricingParams | null }) => void;
  /** Field errors from lib/validation/inputRules. Inline display shows invalid values at once and empty fields after a run attempt. */
  fieldErrors: FieldError[];
  /** The field errors to show inline right now. */
  visibleErrors: FieldError[];
  /** What a correction did to a field, shown under it until that field is edited again. Keyed by field, such as floorUnits. */
  notes: Record<string, string>;
  /** Sets or, with null, clears a field's note. */
  setNote: (field: string, note: string | null) => void;
  /** Clears the notes of every field the test picks, such as the strike rows after a new Number Of Spreads. */
  clearNotes: (pick: (field: string) => boolean) => void;
  /** Today and the last close, which the corrections read. */
  correctionContext: CorrectionContext;
  simulation: SimulationState;
  runSimulation: () => Promise<boolean>;
  lastRun: LastRun | null;
  /** Inputs changed since the last run: the output tabs show the run gate again. */
  staleInputs: boolean;
  /** Only output tab overrides or market data changed: results stay with a banner. */
  stale: boolean;
};

const DeskContext = createContext<DeskContextValue | null>(null);

const neverChanges = () => () => undefined;

/** Equal, with blank numbers equal to each other. */
const same = (a: unknown, b: unknown) => a === b || (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b));

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
/** Each progress step shows at least this long, so the steps can be read. */
const STEP_MS = 120;

/**
 * Run warnings shown as a popup after the simulation, by code. Expiries outside the surface are not one: the default
 * book runs past the shared surface's last row on every run, so the Pricer notes it beside the volatilities instead.
 */
const WARNING_TITLES: Record<string, string> = {
  "loss-cap": "Loss Reaches 100% Before A 90% Fall",
};

function startInputs(mode: InputMode, levels: MarketLevels | null): DeskInputs {
  if (mode === "blank") return blankInputs();
  const spot = levels?.sensexLevel != null && levels.sensexLevel > 0 ? levels.sensexLevel : undefined;
  return defaultInputs({ valuationDate: levels?.valuationDate ?? istTodayYmd(), spot });
}

/** Scroll to and focus the input of a field; a field not on the page yet, such as a row of an unpicked count, goes to its group. */
export function focusField(field: string) {
  const el =
    document.querySelector<HTMLElement>(`[data-testid="${fieldTestId(field)}"]`) ??
    document.querySelector<HTMLElement>(`#group-${1 + INPUT_SECTIONS.indexOf(fieldSection(field))}`);
  if (!el) return;
  // A locked group is collapsed to its header, so the link lands there.
  const target = el.closest<HTMLElement>("[data-locked]") ?? el;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus({ preventScroll: true });
}

export function DeskProvider({ today, children }: {
  /** The server's IST date. The first render reads it on both sides, so a browser on another date does not break hydration. */
  today: string;
  children: ReactNode;
}) {
  const { alert, toast } = useDeskDialog();
  const [mode, setModeState] = useState<InputMode>("default");
  const [inputs, setInputsState] = useState<DeskInputs>(() => defaultInputs({ valuationDate: today }));
  const [levels, setLevels] = useState<MarketLevels | null>(null);
  const [levelsLoading, setLevelsLoading] = useState(true);
  const [market, setMarket] = useState<MarketData>(() => seedMarketData());
  const [marketVersion, setMarketVersion] = useState(0);
  const [datasetSource, setDatasetSource] = useState("seed");
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [datasetFetchedAt, setDatasetFetchedAt] = useState<string | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [dailyVolStatus, setDailyVolStatus] = useState<DailyVolStatus>({ loading: true, error: null, source: null, fileDate: null });
  /** Bumped by Reset Inputs, so the volatility is fetched again for an unchanged underlying and date. */
  const [volEpoch, setVolEpoch] = useState(0);
  /** The latest volatility request: an answer to an older one is dropped. */
  const volRequestRef = useRef(0);
  const [simulation, setSimulation] = useState<SimulationState>({ running: false, step: -1 });
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [spotFetch, setSpotFetch] = useState<{ at: string; spot: number; underlying: Underlying } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const levelsRef = useRef<MarketLevels | null>(null);
  const inputsRef = useRef(inputs);
  const modeRef = useRef<InputMode>("default");
  const marketVersionRef = useRef(0);
  const runningRef = useRef(false);
  /** Successful runs since the page loaded, for the end to end suite. */
  const runCountRef = useRef(0);

  useEffect(() => {
    inputsRef.current = inputs;
  }, [inputs]);

  const bumpMarketVersion = useCallback(() => {
    marketVersionRef.current += 1;
    setMarketVersion(marketVersionRef.current);
  }, []);

  const setInputs = useCallback((patch: InputsPatch) => {
    setInputsState((prev) => {
      const delta = typeof patch === "function" ? patch(prev) : patch;
      return deriveInputs(prev, { ...prev, ...delta });
    });
  }, []);

  const spotFor = (u: Underlying | "", lv: MarketLevels | null): number | null => {
    if (!u) return null;
    const level = lv?.[LEVEL_FIELD[u]];
    return level != null && level > 0 ? level : null;
  };

  /**
   * State is only set after the fetch settles, so this is safe to start from an effect. Blank mode never fills from it, and a
   * late answer fills only what nobody changed while it was on its way: a Spot or Valuation Date typed meanwhile stays.
   */
  const loadLevels = useCallback(async (): Promise<MarketLevels | null> => {
    const before = inputsRef.current;
    try {
      const res = await fetch("/api/market/levels", { cache: "no-store" });
      const data = (await res.json()) as MarketLevels;
      levelsRef.current = data;
      setLevels(data);
      if (modeRef.current === "default") {
        setInputsState((prev) => {
          const close = spotFor(prev.underlying, data);
          if (close == null || !prev.underlying) return prev;
          const spot = same(prev.spot, before.spot) ? close : prev.spot;
          const dateTyped = prev.valuationDate !== before.valuationDate;
          const valuationDate = dateTyped ? prev.valuationDate : (data.valuationDate ?? prev.valuationDate);
          // Untouched default expiries move with the close's date; typed ones stay.
          const untouched = !dateTyped && JSON.stringify(prev.expiryDates) === JSON.stringify(defaultExpiryDates(prev.valuationDate, prev.underlying));
          return deriveInputs(prev, { ...prev, spot, valuationDate, expiryDates: untouched ? defaultExpiryDates(valuationDate, prev.underlying) : prev.expiryDates });
        });
      }
      return data;
    } catch {
      return null;
    } finally {
      setLevelsLoading(false);
    }
  }, []);

  const refreshLevels = useCallback(async () => {
    setLevelsLoading(true);
    return loadLevels();
  }, [loadLevels]);

  const fetchLiveSpot = useCallback(async (): Promise<number | null> => {
    const u = inputsRef.current.underlying;
    if (!u) {
      alert("Select Nifty or Sensex first, so the right close is fetched.", { variant: "warning", title: "Select The Underlying" });
      return null;
    }
    setLevelsLoading(true);
    try {
      const res = await fetch("/api/market/levels", { cache: "no-store" });
      const data = (await res.json()) as MarketLevels;
      levelsRef.current = data;
      setLevels(data);
      const spot = spotFor(u, data);
      if (spot == null) throw new Error("No close was returned.");
      setSpotFetch({ at: data.fetchedAt ?? new Date().toISOString(), spot, underlying: u });
      setInputsState((prev) => deriveInputs(prev, { ...prev, spot }));
      return spot;
    } catch {
      alert("The live close could not be fetched. Type the spot instead.", { variant: "error", title: "Fetch Failed" });
      return null;
    } finally {
      setLevelsLoading(false);
    }
  }, [alert]);

  /**
   * The volatility for an underlying and valuation date, from the NIFTY or SENSEX row of the latest NSE FOVOLT file on or
   * before the date, or FOVOLT's rule on the Yahoo closes when the file cannot be read; a value filled from either is
   * marked "calculated", as against one typed. Only the latest request lands, and it never replaces a typed volatility or
   * one typed while it was on its way.
   */
  const loadDailyVol = useCallback(async (underlying: Underlying, valuationDate: string) => {
    const ticket = ++volRequestRef.current;
    const before = inputsRef.current;
    setDailyVolStatus((s) => ({ ...s, loading: true, error: null }));
    let status: DailyVolStatus;
    let vol: number | null = null;
    try {
      const res = await fetch(`/api/market/volatility?underlying=${underlying}&date=${valuationDate}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || typeof data.dailyVol !== "number") throw new Error(data.error ?? "The Volatility Could Not Be Fetched");
      vol = data.dailyVol as number;
      status = { loading: false, error: null, source: data.source === "yahoo-closes" ? "yahoo-closes" : "nse-fovolt", fileDate: data.fileDate };
    } catch (err) {
      const reason = err instanceof Error && err.message ? err.message : "The Volatility Could Not Be Fetched";
      status = { loading: false, error: `${reason} - Type The Volatility`, source: null, fileDate: null };
    }
    if (ticket !== volRequestRef.current) return;
    setDailyVolStatus(status);
    if (vol == null) return;
    const fetched = vol;
    setInputsState((prev) => {
      const typed = prev.dailyVolSource === "overridden" && Number.isFinite(prev.dailyVol);
      return typed || !same(prev.dailyVol, before.dailyVol) ? prev : deriveInputs(prev, { ...prev, dailyVol: fetched, dailyVolSource: "calculated" });
    });
  }, []);

  // The volatility follows the underlying and the valuation date, in both modes, as soon as both are set.
  const volUnderlying = inputs.underlying;
  const volDate = isValidYmd(inputs.valuationDate) ? inputs.valuationDate : "";
  useEffect(() => {
    if (!volUnderlying || !volDate) {
      volRequestRef.current += 1;
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on a change of underlying or date; the value is set only after the request settles
    void loadDailyVol(volUnderlying, volDate);
  }, [loadDailyVol, volUnderlying, volDate, volEpoch]);

  const loadDataset = useCallback(async (): Promise<MarketData | null> => {
    try {
      const res = await fetch("/api/dataset", { cache: "no-store" });
      if (!res.ok) throw new Error(`The desk database answered ${res.status}`);
      const data = (await res.json()) as { surface: VolSurface; params: PricingParams; surfaceSource: string };
      const next = { surface: normalizeVolSurface(data.surface), params: data.params };
      setMarket(next);
      bumpMarketVersion();
      setDatasetSource(data.surfaceSource);
      setDatasetFetchedAt(new Date().toISOString());
      setDatasetError(null);
      return next;
    } catch {
      setDatasetError("The Surface Could Not Be Loaded - Showing The Built In Surface");
      return null;
    } finally {
      setDatasetLoading(false);
    }
  }, [bumpMarketVersion]);

  const refreshDataset = useCallback(async () => {
    setDatasetLoading(true);
    return loadDataset();
  }, [loadDataset]);

  const applyMarket = useCallback(
    (next: { surface?: VolSurface; params?: PricingParams | null }) => {
      setMarket((prev) => ({
        surface: next.surface ? normalizeVolSurface(next.surface) : prev.surface,
        params: next.params ?? prev.params,
      }));
      bumpMarketVersion();
    },
    [bumpMarketVersion],
  );

  const setUnderlying = useCallback(
    (underlying: Underlying) => {
      if (modeRef.current === "blank") {
        setInputs({ underlying, legVolOverrides: {}, hedgeVolOverride: null });
        return;
      }
      const spot = spotFor(underlying, levelsRef.current);
      setInputs((prev) => ({ underlying, spot: spot ?? prev.spot, legVolOverrides: {}, hedgeVolOverride: null }));
    },
    [setInputs],
  );

  const applyMode = useCallback(
    (next: InputMode) => {
      modeRef.current = next;
      setModeState(next);
      setLastRun(null);
      setSubmitted(false);
      setNotes({});
      const start = startInputs(next, levelsRef.current);
      inputsRef.current = start;
      setInputsState(start);
      // An answer for the old mode's inputs is dropped; the new inputs fetch their own.
      volRequestRef.current += 1;
      setVolEpoch((e) => e + 1);
    },
    [],
  );

  const requestMode = useCallback(
    (next: InputMode) => {
      if (next === modeRef.current) return;
      alert("Switching mode resets every input to the new mode's start state and clears the last results.", {
        variant: "warning",
        title: "Switch Mode And Clear Results",
        okLabel: "Cancel",
        actions: [{ label: "Switch Mode", onClick: () => applyMode(next), testId: "confirm-switch-mode" }],
      });
    },
    [alert, applyMode],
  );

  const resetInputs = useCallback(() => {
    const prev = inputsRef.current;
    setSubmitted(false);
    setNotes({});
    if (modeRef.current === "blank") {
      setInputsState(blankInputs());
      return;
    }
    const u: Underlying = prev.underlying || "Sensex";
    const spot = spotFor(u, levelsRef.current) ?? (Number.isFinite(prev.spot) ? prev.spot : undefined);
    const base = defaultInputs({ valuationDate: levelsRef.current?.valuationDate ?? istTodayYmd(), spot });
    // The defaults are built for Sensex; a kept Nifty takes its own expiry weekday and hedge strike rule.
    setInputsState({ ...base, underlying: u, expiryDates: defaultExpiryDates(base.valuationDate, u), hedgeStrike: Number.isFinite(base.spot) ? autoHedgeStrike(base.spot, u) : NaN });
    // The reset volatility is fetched again, even for the same underlying and date.
    setVolEpoch((e) => e + 1);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch; state is set only after each request settles
    void loadLevels();
    void loadDataset();
  }, [loadDataset, loadLevels]);

  // The steps unlock from the inputs as they are: a step locked a moment too long cannot take focus, so a value typed
  // into it would never commit. Only the messages under the fields wait until typing has stopped for 150 ms.
  // The rules read the browser's clock, as ever, from the render after hydration; the first render reads the server's date.
  const ruleToday = useSyncExternalStore(neverChanges, istTodayYmd, () => today);
  const fieldErrors = useMemo(() => validateDeskInputs(inputs, { today: ruleToday }), [inputs, ruleToday]);
  const [checkedInputs, setCheckedInputs] = useState(inputs);
  useEffect(() => {
    const id = window.setTimeout(() => setCheckedInputs(inputs), 150);
    return () => window.clearTimeout(id);
  }, [inputs]);
  const shownErrors = useMemo(() => validateDeskInputs(checkedInputs, { today: ruleToday }), [checkedInputs, ruleToday]);
  const visibleErrors = useMemo(() => (submitted ? shownErrors : shownErrors.filter((e) => e.kind === "invalid")), [shownErrors, submitted]);

  const runOnce = useCallback(async (): Promise<boolean> => {
    // A value that breaks a rule is corrected, with its note, rather than refused: only empty fields and the like stop a run.
    // The rules load with the first run, so pages that never run, such as Market Data, do not carry them.
    const { correctForRun } = await import("@/lib/validation/corrections");
    const fixed = correctForRun(inputsRef.current, { today: istTodayYmd(), spot: spotFor(inputsRef.current.underlying, levelsRef.current) });
    if (fixed.inputs !== inputsRef.current) {
      inputsRef.current = fixed.inputs;
      setInputsState(fixed.inputs);
      setNotes((n) => ({ ...n, ...fixed.notes }));
    }
    const current = inputsRef.current;
    const errors = validateDeskInputs(current, { today: istTodayYmd() });
    if (errors.length || !isPriceable(current)) {
      setSubmitted(true);
      const first = errors[0];
      const goFirst = () => first && focusField(first.field);
      alert(`${errors.length} ${errors.length === 1 ? "field needs" : "fields need"} attention before the simulation can run.`, {
        variant: "error",
        title: "Missing Or Invalid Inputs",
        groups: groupBySection(errors).map((g) => ({
          title: g.title,
          items: g.items.map((e) => ({ text: `${e.label}: ${e.message}`, onClick: () => focusField(e.field), testId: `fix-${fieldTestId(e.field)}` })),
        })),
        actions: [{ label: "Go To Field", onClick: goFirst, testId: "go-to-first-field" }],
        onClose: goFirst,
      });
      return false;
    }
    setSimulation({ running: true, step: 0 });
    const fetched = await refreshDataset();
    const fresh = fetched ?? market;
    const price = (d: DeskInputs): Promise<HedgingResult | HedgingFailure | null> =>
      isPriceable(d)
        ? priceBook(d, forwardMarket(fresh, d.valuationDate)).catch(() => ({
            ok: false as const,
            errors: [{ field: "", code: "engine", message: "The pricing engine stopped before it finished.", fix: "Run the simulation again." }],
            warnings: [],
          }))
        : Promise.resolve(null);
    // The engine works in its own thread while the steps show.
    let priced = inputsRef.current;
    const first = price(priced);
    for (let step = 1; step < SIMULATION_STEPS.length; step++) {
      setSimulation({ running: true, step });
      await wait(STEP_MS);
    }
    let result = await first;
    // The run prices the inputs as they stand when it finishes, so a change made during the run is in the result.
    if (inputsRef.current !== priced) {
      priced = inputsRef.current;
      result = await price(priced);
    }
    setSimulation({ running: false, step: SIMULATION_STEPS.length });
    if (!result || !result.ok) {
      const first = result && !result.ok ? result.errors[0] : undefined;
      alert(first?.message ?? "The inputs changed during the run. Run it again.", {
        variant: "error",
        title: first?.code === "goal-seek" ? "Could Not Solve" : "Cannot Run The Simulation",
        fix: first?.fix,
      });
      return false;
    }
    runCountRef.current += 1;
    setLastRun({ result, market: fresh, ...splitKeys(priced), marketVersion: marketVersionRef.current, at: new Date().toISOString() });
    if (traceEnabled(window.location.search)) tracePipeline(result);
    if (!fetched) {
      alert("The desk database could not be reached during the run, so it priced on the surface already loaded on this page.", {
        variant: "warning",
        title: "Priced On The Loaded Surface",
        fix: "Check the connection, then run again to price on the latest saved surface.",
      });
    }
    for (const w of result.warnings) {
      const title = WARNING_TITLES[w.code ?? ""];
      if (title) alert(w.message, { variant: "warning", title, fix: w.fix });
    }
    toast("Simulation Completed");
    return true;
  }, [alert, market, refreshDataset, toast]);

  const runSimulation = useCallback(async (): Promise<boolean> => {
    // One run at a time: clicks while a run is going are ignored.
    if (runningRef.current) return false;
    runningRef.current = true;
    try {
      return await runOnce();
    } finally {
      runningRef.current = false;
    }
  }, [runOnce]);

  const keys = useMemo(() => splitKeys(inputs), [inputs]);

  const setNote = useCallback((field: string, note: string | null) => {
    setNotes((n) => {
      if ((n[field] ?? null) === note) return n;
      const next = { ...n };
      if (note) next[field] = note;
      else delete next[field];
      return next;
    });
  }, []);
  const clearNotes = useCallback(
    (pick: (field: string) => boolean) => setNotes((n) => (Object.keys(n).some(pick) ? Object.fromEntries(Object.entries(n).filter(([f]) => !pick(f))) : n)),
    [],
  );
  const closeSpot = spotFor(inputs.underlying, levels);
  const correctionContext = useMemo<CorrectionContext>(() => ({ today: ruleToday, spot: closeSpot }), [ruleToday, closeSpot]);

  const spotFetchedAt =
    mode === "default"
      ? (levels?.fetchedAt ?? null)
      : spotFetch && spotFetch.spot === inputs.spot && spotFetch.underlying === inputs.underlying
        ? spotFetch.at
        : null;

  const staleInputs = lastRun != null && lastRun.inputsKey !== keys.inputsKey;
  const stale = lastRun != null && (staleInputs || lastRun.overridesKey !== keys.overridesKey || lastRun.marketVersion !== marketVersion);

  // The end to end suite reads the last result here; production builds leave NEXT_PUBLIC_E2E unset.
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_E2E !== "1") return;
    (window as unknown as { __HS_TEST__?: unknown }).__HS_TEST__ = { result: lastRun?.result ?? null, inputs, mode, stale, runs: runCountRef.current };
  }, [lastRun, inputs, mode, stale]);

  const value = useMemo<DeskContextValue>(
    () => ({
      mode,
      requestMode,
      inputs,
      setInputs,
      resetInputs,
      setUnderlying,
      levels,
      levelsLoading,
      refreshLevels,
      fetchLiveSpot,
      spotFetchedAt,
      dailyVolStatus,
      market,
      datasetSource,
      datasetLoading,
      datasetFetchedAt,
      datasetError,
      refreshDataset,
      applyMarket,
      fieldErrors,
      visibleErrors,
      notes,
      setNote,
      clearNotes,
      correctionContext,
      simulation,
      runSimulation,
      lastRun,
      staleInputs,
      stale,
    }),
    [
      spotFetchedAt,
      mode,
      requestMode,
      inputs,
      setInputs,
      resetInputs,
      setUnderlying,
      levels,
      levelsLoading,
      refreshLevels,
      fetchLiveSpot,
      dailyVolStatus,
      market,
      datasetSource,
      datasetLoading,
      datasetFetchedAt,
      datasetError,
      refreshDataset,
      applyMarket,
      fieldErrors,
      visibleErrors,
      notes,
      setNote,
      clearNotes,
      correctionContext,
      simulation,
      runSimulation,
      lastRun,
      staleInputs,
      stale,
    ],
  );

  return <DeskContext.Provider value={value}>{children}</DeskContext.Provider>;
}

export function useDesk(): DeskContextValue {
  const ctx = useContext(DeskContext);
  if (!ctx) throw new Error("useDesk requires DeskProvider");
  return ctx;
}
