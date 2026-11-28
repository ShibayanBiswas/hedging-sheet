"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { useDesk } from "@/lib/context/desk-provider";
import { validateDeskInputs, type FieldError } from "@/lib/validation/inputRules";

type FieldErrors = {
  /** Every field rule broken by the inputs as they stand: the steps unlock from these. */
  fieldErrors: FieldError[];
  /** The ones to show under their fields now: invalid values at once, empty fields after a run attempt. */
  visibleErrors: FieldError[];
};

const FieldErrorsContext = createContext<FieldErrors | null>(null);

/**
 * The Inputs page's field rules. Only that page reads them, so the rules and the payoff engine they call load with it and not
 * with every tab. The steps unlock from the inputs as they are: a step locked a moment too long cannot take focus, so a value
 * typed into it would never commit. Only the messages under the fields wait until typing has stopped for 150 ms.
 */
export function FieldErrorsProvider({ children }: { children: ReactNode }) {
  const { inputs, submitted, correctionContext } = useDesk();
  const today = correctionContext.today;
  const fieldErrors = useMemo(() => validateDeskInputs(inputs, { today }), [inputs, today]);
  const [checkedInputs, setCheckedInputs] = useState(inputs);
  useEffect(() => {
    const id = window.setTimeout(() => setCheckedInputs(inputs), 150);
    return () => window.clearTimeout(id);
  }, [inputs]);
  const shownErrors = useMemo(() => validateDeskInputs(checkedInputs, { today }), [checkedInputs, today]);
  const visibleErrors = useMemo(() => (submitted ? shownErrors : shownErrors.filter((e) => e.kind === "invalid")), [shownErrors, submitted]);
  const value = useMemo(() => ({ fieldErrors, visibleErrors }), [fieldErrors, visibleErrors]);
  return <FieldErrorsContext.Provider value={value}>{children}</FieldErrorsContext.Provider>;
}

export function useFieldErrors(): FieldErrors {
  const ctx = useContext(FieldErrorsContext);
  if (!ctx) throw new Error("useFieldErrors requires FieldErrorsProvider");
  return ctx;
}
