"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Eraser, RotateCcw } from "lucide-react";

import { InputGroups } from "@/components/inputs/input-sections";
import { InputModeSwitch } from "@/components/inputs/input-mode-switch";
import { RunSimulationButton } from "@/components/ui/run-simulation-button";
import { TabActions } from "@/components/ui/tab-actions";
import { useDeskDialog } from "@/lib/context/desk-dialog-provider";
import { FieldErrorsProvider, useFieldErrors } from "@/lib/context/field-errors";
import { useDesk } from "@/lib/context/desk-provider";
import { focusField } from "@/lib/validation/field-focus";
import { CORRECTED_AT_RUN } from "@/lib/validation/corrections";
import { INLINE_ONLY_CODES } from "@/lib/validation/inputRules";

/**
 * Rules across fields that nothing corrects open a popup the moment a value breaks them. A rule Run Simulation corrects shows
 * under its field instead, and empty fields wait for Run Simulation.
 */
function EdgeCasePopups() {
  const { fieldErrors } = useFieldErrors();
  const { alert } = useDeskDialog();
  const shown = useRef(new Set<string>());

  useEffect(() => {
    const current = fieldErrors.filter((e) => e.kind === "invalid" && e.code && !INLINE_ONLY_CODES.has(e.code) && !CORRECTED_AT_RUN.has(e.code));
    const keys = new Set(current.map((e) => `${e.code}:${e.field}`));
    // Forget fixed issues so they can pop again if they come back.
    for (const k of [...shown.current]) if (!keys.has(k)) shown.current.delete(k);
    const fresh = current.filter((e) => !shown.current.has(`${e.code}:${e.field}`));
    if (!fresh.length) return;
    const id = window.setTimeout(() => {
      const first = fresh[0]!;
      for (const e of fresh) shown.current.add(`${e.code}:${e.field}`);
      const title = first.code === "coupon-unreachable" ? "Coupon Not Reachable" : "Please Fix This Input";
      alert(first.message, { variant: "error", title, fix: first.fix, onClose: () => focusField(first.field) });
    }, 900);
    return () => window.clearTimeout(id);
  }, [alert, fieldErrors]);
  return null;
}

export default function InputsPage() {
  const { mode, resetInputs, staleInputs, simulation, lastRun, stale } = useDesk();
  const router = useRouter();

  return (
    <FieldErrorsProvider>
      <EdgeCasePopups />
      {/* The Run bar sits flush on the page's bottom edge: the negative margin takes back the main padding below it. */}
      <div className="inputs-page -mb-6 flex w-full flex-col gap-2">
        <div className="inputs-intro">
          <h1 className="font-bold tracking-tight text-ink text-h1">Inputs</h1>
          <div className="inputs-mode">
            <InputModeSwitch />
          </div>
          <TabActions tab="inputs">
            <button type="button" className="btn-animated btn-motion btn-ghost btn-compact tab-action" onClick={resetInputs} data-testid="reset-inputs">
              <span className="relative z-10 inline-flex items-center gap-2">
                {mode === "default" ? <RotateCcw className="icon-sm" aria-hidden /> : <Eraser className="icon-sm" aria-hidden />}
                {mode === "default" ? "Reset To Defaults" : "Clear All Inputs"}
              </span>
            </button>
          </TabActions>
        </div>
        <InputGroups />
        <div className="hs-run-bar">
          <div className="min-w-0 flex-1">
            <RunSimulationButton slim onDone={() => router.push("/summary")} />
          </div>
          {staleInputs ? (
            <span className="hs-chip hs-chip-maroon shrink-0" data-testid="stale-chip">
              Inputs Changed · Run Again
            </span>
          ) : (
            <span className="hs-chip shrink-0" data-testid="run-status">
              {simulation.running ? "Running" : !lastRun ? "Not Run" : stale ? "Inputs Changed" : "Up To Date"}
            </span>
          )}
        </div>
      </div>
    </FieldErrorsProvider>
  );
}
