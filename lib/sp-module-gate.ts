/**
 * SP Workstation module gate (owner decision, 6 Dec 2026): this app opens only inside the signed-in SP Workstation.
 *
 * The Workstation puts a five-minute token in the frame URL (`?sp_gate=`): HMAC-SHA256 over
 * `v1.<moduleId>.<userId>.<expUnix>` with the shared secret SP_MODULE_GATE_SECRET. The proxy swaps a valid token for a
 * signed 12-hour cookie (HttpOnly, Secure, SameSite=None, Partitioned, so it works in the cross-site frame with
 * third-party cookies blocked) and reloads the same URL without the token. With no secret set, nothing is enforced.
 *
 * Self-contained on purpose: the same file is copied into every SP module and the Workstation (no shared package).
 * Web Crypto only, so it runs in the Edge and Node runtimes alike.
 */

export const GATE_PARAM = "sp_gate";
export const GATE_COOKIE = "sp_module_gate";
export const GATE_TOKEN_TTL_S = 5 * 60;
export const GATE_COOKIE_TTL_S = 12 * 60 * 60;
export const WORKSTATION_LOGIN_URL = "https://sp-workstation.vercel.app/login";

/** Clock skew allowed between the Workstation and the module when checking how far ahead an expiry may sit. */
const SKEW_S = 60;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TOKEN_KIND = "v1";
const COOKIE_KIND = "c1";
/** Next build files, the image optimizer, Vercel's own scripts, and image and font files. */
const STATIC_ASSET = /^\/(?:_next\/static\/|_next\/image|_vercel\/|favicon\.ico$)|\.(?:png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot)$/i;

export type GateFailure = "missing" | "malformed" | "wrong-module" | "expired" | "bad-signature";
export type GateCheck = { ok: true; userId: string; exp: number } | { ok: false; reason: GateFailure };
export type GateDecision =
  | { kind: "pass" }
  | { kind: "enter"; location: string; setCookie: string }
  | { kind: "login"; framed: boolean }
  | { kind: "unauthorized" };
export type GateOptions = {
  /** SP_MODULE_GATE_SECRET. Unset or blank: the gate is off. */
  secret: string | undefined;
  /** This app's id, the Workstation route slug it is opened under. */
  moduleId: string;
  /** Requests this app serves without the gate: crons and server calls carrying their own secret. */
  allow?: (request: Request, path: string) => boolean;
  nowSec?: number;
};

const encoder = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    keys.set(secret, key);
  }
  return key;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] as number);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signature(secret: string, payload: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload))));
}

/** Constant-time for strings of equal length; a length mismatch returns at once (lengths are not secret). */
export function sameSecret(given: string | null | undefined, secret: string | null | undefined): boolean {
  if (!given || !secret || given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i += 1) diff |= given.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

async function mint(kind: string, secret: string, moduleId: string, userId: string, exp: number): Promise<string> {
  if (!ID.test(moduleId) || !ID.test(userId) || !Number.isSafeInteger(exp)) throw new Error("Gate token fields are not valid.");
  const payload = `${kind}.${moduleId}.${userId}.${exp}`;
  return `${payload}.${await signature(secret, payload)}`;
}

async function check(kind: string, lifetime: number, value: string | null | undefined, secret: string, moduleId: string, nowSec: number): Promise<GateCheck> {
  if (!value) return { ok: false, reason: "missing" };
  const parts = value.split(".");
  const [head, mod, userId, expRaw, sig] = parts;
  if (parts.length !== 5 || head !== kind || !mod || !userId || !expRaw || !sig) return { ok: false, reason: "malformed" };
  if (!ID.test(mod) || !ID.test(userId) || !/^\d{1,12}$/.test(expRaw)) return { ok: false, reason: "malformed" };
  if (!sameSecret(sig, await signature(secret, `${kind}.${mod}.${userId}.${expRaw}`))) return { ok: false, reason: "bad-signature" };
  if (mod !== moduleId) return { ok: false, reason: "wrong-module" };
  const exp = Number(expRaw);
  if (exp <= nowSec) return { ok: false, reason: "expired" };
  // A signed expiry further out than this kind ever gets (a cookie value replayed as a URL token).
  if (exp > nowSec + lifetime + SKEW_S) return { ok: false, reason: "malformed" };
  return { ok: true, userId, exp };
}

/** Workstation side: the five-minute URL token for one module load. */
export function mintGateToken(secret: string, moduleId: string, userId: string, nowSec = nowSeconds()): Promise<string> {
  return mint(TOKEN_KIND, secret, moduleId, userId, nowSec + GATE_TOKEN_TTL_S);
}

export function verifyGateToken(token: string | null | undefined, secret: string, moduleId: string, nowSec = nowSeconds()): Promise<GateCheck> {
  return check(TOKEN_KIND, GATE_TOKEN_TTL_S, token, secret, moduleId, nowSec);
}

/** Module side: the 12-hour cookie value a valid token is swapped for. */
export function mintGateCookie(secret: string, moduleId: string, userId: string, nowSec = nowSeconds()): Promise<string> {
  return mint(COOKIE_KIND, secret, moduleId, userId, nowSec + GATE_COOKIE_TTL_S);
}

export function verifyGateCookie(value: string | null | undefined, secret: string, moduleId: string, nowSec = nowSeconds()): Promise<GateCheck> {
  return check(COOKIE_KIND, GATE_COOKIE_TTL_S, value, secret, moduleId, nowSec);
}

export function gateCookieHeader(value: string): string {
  return `${GATE_COOKIE}=${value}; Path=/; Max-Age=${GATE_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

/** Every value sent under `name` (a browser can hold a partitioned and an unpartitioned copy). */
export function cookieValues(header: string | null, name: string): string[] {
  if (!header) return [];
  return header
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
    .map((part) => part.slice(name.length + 1));
}

/** True when the request carries `secret` as a bearer token or in one of `headerNames` (e.g. a cron or a sync key). */
export function carriesSecret(request: Request, secret: string | undefined, headerNames: string[] = []): boolean {
  const expected = secret?.trim();
  if (!expected) return false;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  return sameSecret(bearer, expected) || headerNames.some((name) => sameSecret(request.headers.get(name)?.trim(), expected));
}

export function isStaticAsset(path: string): boolean {
  return STATIC_ASSET.test(path);
}

export async function decideGate(request: Request, options: GateOptions): Promise<GateDecision> {
  const secret = options.secret?.trim();
  if (!secret) return { kind: "pass" };
  const url = new URL(request.url);
  const path = url.pathname;
  if (isStaticAsset(path) || path === "/api/health" || options.allow?.(request, path)) return { kind: "pass" };

  const now = options.nowSec ?? nowSeconds();
  const token = url.searchParams.get(GATE_PARAM);
  if (token && (request.method === "GET" || request.method === "HEAD")) {
    const checked = await verifyGateToken(token, secret, options.moduleId, now);
    if (checked.ok) {
      url.searchParams.delete(GATE_PARAM);
      return { kind: "enter", location: url.toString(), setCookie: gateCookieHeader(await mintGateCookie(secret, options.moduleId, checked.userId, now)) };
    }
  }
  for (const value of cookieValues(request.headers.get("cookie"), GATE_COOKIE)) {
    if ((await verifyGateCookie(value, secret, options.moduleId, now)).ok) return { kind: "pass" };
  }
  if (path === "/api" || path.startsWith("/api/")) return { kind: "unauthorized" };
  return { kind: "login", framed: request.headers.get("sec-fetch-dest") === "iframe" };
}

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * The response for a gated request, or null to serve it. A page outside the Workstation goes to its login; inside a frame
 * (the cookie lapsed or was blocked) the login cannot be framed, so a short page links out to it instead.
 */
export async function moduleGate(request: Request, options: GateOptions): Promise<Response | null> {
  const decision = await decideGate(request, options);
  switch (decision.kind) {
    case "pass":
      return null;
    case "enter": {
      const headers = new Headers({ ...NO_STORE, Location: decision.location, "Referrer-Policy": "no-referrer" });
      headers.append("Set-Cookie", decision.setCookie);
      return new Response(null, { status: 302, headers });
    }
    case "unauthorized":
      return Response.json(
        { error: "Open this module from the SP Workstation.", login: WORKSTATION_LOGIN_URL },
        { status: 401, headers: NO_STORE },
      );
    case "login":
      if (!decision.framed) return new Response(null, { status: 302, headers: { ...NO_STORE, Location: WORKSTATION_LOGIN_URL } });
      return new Response(
        `<!doctype html><meta charset="utf-8"><title>SP Workstation</title><body style="font:14px system-ui,sans-serif;padding:24px">` +
          `<p>This module opens only inside the SP Workstation, and its access here has ended.</p>` +
          `<p><a href="${WORKSTATION_LOGIN_URL}" target="_top">Sign in to the SP Workstation again</a></p></body>`,
        { status: 401, headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8" } },
      );
  }
}
