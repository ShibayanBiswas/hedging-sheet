import { formatDate, isValidYmd } from "@/lib/engine/dates";
import { MAX_EXPIRIES, MIN_EXPIRIES, snapExpiry } from "@/lib/engine/schedule";
import { MAX_LEVEL, MAX_POSITION_QUANTITY, MAX_POSITIONS } from "@/lib/engine/payoff";
import type { PositionType, StrikeSide, Underlying } from "@/lib/engine/types";
import type { DeskPosition } from "@/lib/inputs/draft";

/** At most this many expiries in one paste. */
const MAX_PASTE_ROWS = MAX_EXPIRIES;

type BulkRow<T> = { raw: string; value: T | null; note?: string; error?: string };
export type BulkResult<T> = { rows: Array<BulkRow<T>>; error: string | null; ok: boolean };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Rows of a pasted block: one per line, cells split on tabs, commas or semicolons; empty lines dropped. */
function splitRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/[\t,;]/).map((c) => c.trim()))
    .filter((cells) => cells.some(Boolean));
}

/** A typed date as yyyy-mm-dd: 2030-04-25, 25-Apr-2030, 25 Apr 30, 25/04/2030, 25-04-2030. Null when it is not a real date. */
export function parsePastedDate(text: string): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s](\d{2}|\d{4})$/.exec(t))) {
    const mi = MONTHS.indexOf(match[2]!.toLowerCase());
    if (mi < 0) return null;
    [d, m, y] = [Number(match[1]), mi + 1, Number(match[3])];
    if (y < 100) y += 2000;
  } else if ((match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const ymd = `${y}-${pad(m)}-${pad(d)}`;
  return isValidYmd(ymd) ? ymd : null;
}

/**
 * Pasted expiries: one date per cell, across or down. Each moves to its month's last expiry weekday;
 * every one must fall after the Valuation Date and after the one before.
 */
export function parseExpiryPaste(text: string, ctx: { valuationDate: string; underlying: Underlying }): BulkResult<string> {
  const cells = splitRows(text).flat().filter(Boolean);
  if (!cells.length) return { rows: [], error: "Paste one date per line or per cell.", ok: false };
  if (cells.length > MAX_PASTE_ROWS) return { rows: [], error: `At most ${MAX_PASTE_ROWS} expiries can be pasted; this paste has ${cells.length}.`, ok: false };
  let prev: string | null = null;
  const rows = cells.map((raw): BulkRow<string> => {
    const parsed = parsePastedDate(raw);
    if (!parsed) return { raw, value: null, error: "Not a date. Use 25-Apr-2030 or 2030-04-25." };
    const snapped = snapExpiry(parsed, ctx.underlying);
    const note = snapped !== parsed ? `Moved To ${formatDate(snapped)}` : undefined;
    if (isValidYmd(ctx.valuationDate) && snapped <= ctx.valuationDate) return { raw, value: snapped, note, error: "Falls on or before the Valuation Date." };
    if (prev && snapped <= prev) return { raw, value: snapped, note, error: "Does not fall after the expiry above." };
    prev = snapped;
    return { raw, value: snapped, note };
  });
  const tooFew = rows.length < MIN_EXPIRIES;
  return { rows, error: tooFew ? `Paste at least ${MIN_EXPIRIES} expiry.` : null, ok: !tooFew && rows.every((r) => !r.error) };
}

const TYPE: Record<string, PositionType> = { p: "P", put: "P", c: "C", call: "C", f: "F", fut: "F", futures: "F", future: "F" };
const SIDE: Record<string, StrikeSide> = { b: "B", buy: "B", s: "S", sell: "S" };

/**
 * Pasted option positions, one per line, in any order: Level %, then Put, Call or Futures, then optionally Buy Or Sell, then
 * optionally the Quantity. A Quantity turns that position's Override on, Buy Or Sell giving its sign; without one the quantity
 * follows the payoff. 1 to 20 rows; a level may repeat, as a straddle needs.
 */
export function parsePositionPaste(text: string): BulkResult<DeskPosition> {
  const lines = splitRows(text);
  if (!lines.length) return { rows: [], error: "Paste one position per line: Level %, Put, Call Or Futures, Buy Or Sell, Quantity.", ok: false };
  if (lines.length > MAX_POSITIONS) return { rows: [], error: `At most ${MAX_POSITIONS} positions can be pasted; this paste has ${lines.length}.`, ok: false };
  const rows = lines.map((cells): BulkRow<DeskPosition> => {
    const raw = cells.join(" · ");
    const percent = Number((cells[0] ?? "").replace(/[%\s]/g, ""));
    if (!cells[0] || !Number.isFinite(percent)) return { raw, value: null, error: "The level is not a number." };
    if (!(percent > 0 && percent <= MAX_LEVEL)) return { raw, value: null, error: `The level must be above 0% and at most ${MAX_LEVEL}%.` };
    const type = TYPE[(cells[1] ?? "p").toLowerCase()];
    if (!type) return { raw, value: null, error: "The type must be Put, Call or Futures." };
    const sideText = (cells[2] ?? "").toLowerCase();
    const side: StrikeSide | "" | undefined = sideText ? SIDE[sideText] : "";
    if (side === undefined) return { raw, value: null, error: "Buy Or Sell must be Buy or Sell, or left out to follow the payoff." };
    if (!cells[3]) return { raw, value: { percent, type, side, quantity: null } };
    const quantity = Number(cells[3].replace(/,/g, ""));
    if (!(Number.isFinite(quantity) && quantity > 0 && quantity <= MAX_POSITION_QUANTITY)) {
      return { raw, value: null, error: `The quantity must be above 0 and at most ${MAX_POSITION_QUANTITY}; Buy Or Sell gives the sign.` };
    }
    return { raw, value: { percent, type, side, quantity } };
  });
  return { rows, error: null, ok: rows.every((r) => !r.error) };
}
