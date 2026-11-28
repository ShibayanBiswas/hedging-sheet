/**
 * Where the daily volatility on the page came from: NSE's FOVOLT file, or, when that cannot be read, FOVOLT's own rule run
 * here on the Yahoo closes.
 */
export type VolatilitySource = "nse-fovolt" | "yahoo-closes";

export const VOLATILITY_SOURCE_LABEL: Record<VolatilitySource, string> = {
  "nse-fovolt": "NSE FOVOLT",
  "yahoo-closes": "FOVOLT Rule On Yahoo Closes",
};

/** The Volatility card's chip for a value that was not typed: the file read is Fetched, the rule run here is Calculated. */
export function volatilityStatusText(source: VolatilitySource | null | undefined): string {
  return source === "yahoo-closes" ? "Calculated" : "Fetched";
}
