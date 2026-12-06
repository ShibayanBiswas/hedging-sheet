import crypto from "node:crypto";

import { NextResponse } from "next/server";

import { DESK_KEY_HEADER } from "@/lib/desk-key";

const WINDOW_MS = 10 * 60_000;
/**
 * Per address per ten minutes, per server instance, counted apart: wrong Desk Keys, which a guesser makes, and saves with the
 * right one, which a whole office behind one address makes. Wrong keys never use up the office's saves.
 */
const failedLimit = () => Number(process.env.DESK_KEY_FAIL_LIMIT) || 20;
const saveLimit = () => Number(process.env.DESK_WRITE_LIMIT) || 120;
const failed = new Map<string, number[]>();
const saves = new Map<string, number[]>();

export function resetWriteGuard(): void {
  failed.clear();
  saves.clear();
}

const recentOf = (book: Map<string, number[]>, address: string, now: number) => (book.get(address) ?? []).filter((t) => now - t < WINDOW_MS);
const waitFor = (recent: number[], now: number) => ({ "Retry-After": String(Math.ceil((WINDOW_MS - (now - recent[0]!)) / 1000)) });

function refuse(status: number, error: string, issue: string, headers?: Record<string, string>) {
  return NextResponse.json({ error, issues: [issue] }, { status, headers });
}

function sameKey(given: string, secret: string): boolean {
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Every write needs the Desk Key set on the server as DESK_WRITE_KEY. Wrong keys and saves are rate limited apart, and bodies
 * over maxBytes are refused before they are read. Returns a response to send back, or null to go ahead.
 */
export function guardWrite(req: Request, maxBytes: number): NextResponse | null {
  const secret = process.env.DESK_WRITE_KEY?.trim();
  if (!secret) return refuse(503, "Saving Is Turned Off", "This deployment has no Desk Key, so nothing can be saved.");

  const address = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const now = Date.now();
  // Too many wrong keys stop every key from this address for a while, before the key is compared, so guessing gains nothing.
  const wrong = recentOf(failed, address, now);
  if (wrong.length >= failedLimit()) return refuse(429, "Too Many Wrong Desk Keys", "Wait a few minutes before trying the Desk Key again.", waitFor(wrong, now));
  if (!sameKey(req.headers.get(DESK_KEY_HEADER) ?? "", secret)) {
    failed.set(address, [...wrong, now]);
    return refuse(401, "Desk Key Required", "Enter the Desk Key to save.");
  }
  const done = recentOf(saves, address, now);
  if (done.length >= saveLimit()) return refuse(429, "Too Many Saves", "Wait a few minutes before saving again.", waitFor(done, now));
  saves.set(address, [...done, now]);
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > maxBytes) return refuse(413, "Too Large", `Keep the upload under ${Math.round(maxBytes / 1024 / 1024)} megabytes.`);
  return null;
}

/** Reads a JSON body up to maxBytes, whatever the declared length. */
export async function readJsonBody(req: Request, maxBytes: number): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const text = await req.text().catch(() => "");
  if (Buffer.byteLength(text) > maxBytes) return { ok: false, response: refuse(413, "Too Large", "The data is too large to save.") };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, response: refuse(400, "Not Valid", "The data could not be read.") };
  }
}
