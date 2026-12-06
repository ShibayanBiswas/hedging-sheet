/**
 * Guards for the market routes that reach NSE and Yahoo for a chosen date: the date must fall in a recent window, and a failed
 * answer is kept for a short while, so a burst of the same failing request reaches upstream once, not once per caller.
 */
import { addDays, deskNow, istTodayYmd } from "@/lib/engine/dates";

/** How far back a date may go: ten years covers every workbook the desk reproduces, from 2019 on. */
const WINDOW_DAYS = 3653;
/** How long one instance repeats a failed answer instead of asking upstream again. */
const FAILURE_TTL_MS = 60_000;

const failures = new Map<string, { at: number; value: unknown }>();

/** A date in the window, a later one moved to today; null when it is older than the window. */
export function dateInWindow(ymd: string): string | null {
  const today = istTodayYmd(deskNow());
  if (ymd > today) return today;
  return ymd < addDays(today, -WINDOW_DAYS) ? null : ymd;
}

/** The failed answer this instance gave for this request in the last minute, if any. */
export function recentFailure<T>(key: string): T | null {
  const hit = failures.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > FAILURE_TTL_MS) {
    failures.delete(key);
    return null;
  }
  return hit.value as T;
}

export function rememberFailure(key: string, value: unknown): void {
  failures.set(key, { at: Date.now(), value });
}

/** Forgets every kept failure, for tests that answer the same request differently in turn. */
export function resetMarketFailures(): void {
  failures.clear();
}
