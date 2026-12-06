// SP Workstation module gate: token, cookie and request checks.
import assert from "node:assert/strict";
import { describe, it } from "vitest";

import {
  GATE_COOKIE,
  GATE_COOKIE_TTL_S,
  GATE_TOKEN_TTL_S,
  WORKSTATION_LOGIN_URL,
  carriesSecret,
  decideGate,
  mintGateCookie,
  mintGateToken,
  moduleGate,
  verifyGateCookie,
  verifyGateToken,
} from "@/lib/sp-module-gate";

const SECRET = "test-secret-not-the-real-one-0123456789abcdef";
const MODULE = "test-module";
const USER = "64f0c0ffee0123456789abcd";
const NOW = 1_800_000_000;
const ORIGIN = "https://module.example.test";

function req(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Request {
  return new Request(`${ORIGIN}${path}`, init);
}

describe("gate token", () => {
  it("accepts a token for this module before it expires", async () => {
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    assert.deepEqual(await verifyGateToken(token, SECRET, MODULE, NOW), { ok: true, userId: USER, exp: NOW + GATE_TOKEN_TTL_S });
    assert.equal((await verifyGateToken(token, SECRET, MODULE, NOW + GATE_TOKEN_TTL_S - 1)).ok, true);
  });

  it("refuses an expired token", async () => {
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    assert.deepEqual(await verifyGateToken(token, SECRET, MODULE, NOW + GATE_TOKEN_TTL_S), { ok: false, reason: "expired" });
  });

  it("refuses a token minted for another module", async () => {
    const token = await mintGateToken(SECRET, "other-module", USER, NOW);
    assert.deepEqual(await verifyGateToken(token, SECRET, MODULE, NOW), { ok: false, reason: "wrong-module" });
  });

  it("refuses a tampered token", async () => {
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    const parts = token.split(".");
    const otherUser = [parts[0], parts[1], "someone-else", parts[3], parts[4]].join(".");
    const laterExpiry = [parts[0], parts[1], parts[2], String(NOW + 200), parts[4]].join(".");
    const sig = parts[4] as string;
    const flipped = [...parts.slice(0, 4), (sig[0] === "A" ? "B" : "A") + sig.slice(1)].join(".");
    for (const bad of [otherUser, laterExpiry, flipped]) {
      assert.deepEqual(await verifyGateToken(bad, SECRET, MODULE, NOW), { ok: false, reason: "bad-signature" });
    }
    assert.deepEqual(await verifyGateToken(token, "another-secret", MODULE, NOW), { ok: false, reason: "bad-signature" });
  });

  it("refuses a missing or malformed token", async () => {
    for (const missing of [undefined, null, ""]) {
      assert.deepEqual(await verifyGateToken(missing, SECRET, MODULE, NOW), { ok: false, reason: "missing" });
    }
    const malformed = ["x", "v1.a.b.c", "v1.a.b.c.d.e", "v2.test-module.u.1.sig", "v1.test-module.u.soon.sig", "v1.test module.u.1.sig"];
    malformed.push("v1..u.1.sig", "v1.m..1.sig", "v1.m.u..sig", "v1.m.u.1.");
    for (const bad of malformed) {
      assert.deepEqual(await verifyGateToken(bad, SECRET, MODULE, NOW), { ok: false, reason: "malformed" });
    }
  });

  it("will not mint fields that could break the format", async () => {
    await assert.rejects(mintGateToken(SECRET, MODULE, "a.b", NOW));
    await assert.rejects(mintGateToken(SECRET, "", USER, NOW));
  });

  it("reads the clock when no time is given", async () => {
    const token = await mintGateToken(SECRET, MODULE, USER);
    assert.equal((await verifyGateToken(token, SECRET, MODULE)).ok, true);
    const cookie = await mintGateCookie(SECRET, MODULE, USER);
    assert.equal((await verifyGateCookie(cookie, SECRET, MODULE)).ok, true);
    const decision = await decideGate(req(`/?sp_gate=${token}`, { method: "HEAD" }), { secret: SECRET, moduleId: MODULE });
    assert.equal(decision.kind, "enter");
  });

  it("keeps cookie values and URL tokens apart", async () => {
    const cookie = await mintGateCookie(SECRET, MODULE, USER, NOW);
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    assert.equal((await verifyGateCookie(cookie, SECRET, MODULE, NOW + GATE_COOKIE_TTL_S - 1)).ok, true);
    assert.deepEqual(await verifyGateCookie(cookie, SECRET, MODULE, NOW + GATE_COOKIE_TTL_S), { ok: false, reason: "expired" });
    assert.deepEqual(await verifyGateToken(cookie, SECRET, MODULE, NOW), { ok: false, reason: "malformed" });
    assert.deepEqual(await verifyGateCookie(token, SECRET, MODULE, NOW), { ok: false, reason: "malformed" });
  });
});

describe("gate decision", () => {
  const options = { secret: SECRET, moduleId: MODULE, nowSec: NOW };

  it("serves everything while the secret is unset or blank", async () => {
    for (const secret of [undefined, "", "   "]) {
      assert.deepEqual(await decideGate(req("/api/book"), { ...options, secret }), { kind: "pass" });
      assert.equal(await moduleGate(req("/"), { ...options, secret }), null);
    }
  });

  it("serves static assets, the health check and allowed server calls", async () => {
    for (const path of ["/_next/static/chunks/a.js", "/_next/image?url=%2Fbrand%2Fa.png", "/favicon.ico", "/brand/logo.png", "/fonts/a.woff2", "/api/health"]) {
      assert.deepEqual(await decideGate(req(path), options), { kind: "pass" }, path);
    }
    const allow = (request: Request, path: string) => path === "/api/cron" && carriesSecret(request, "cron-secret");
    assert.deepEqual(await decideGate(req("/api/cron", { headers: { authorization: "Bearer cron-secret" } }), { ...options, allow }), { kind: "pass" });
    assert.deepEqual(await decideGate(req("/api/cron", { headers: { authorization: "Bearer wrong" } }), { ...options, allow }), { kind: "unauthorized" });
    assert.deepEqual(await decideGate(req("/api/health/deep"), options), { kind: "unauthorized" });
  });

  it("swaps a valid token for the cookie and drops the token from the URL", async () => {
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    const decision = await decideGate(req(`/desk?tab=2&sp_gate=${token}`), options);
    assert.equal(decision.kind, "enter");
    if (decision.kind !== "enter") return;
    assert.equal(decision.location, `${ORIGIN}/desk?tab=2`);
    assert.match(decision.setCookie, /^sp_module_gate=c1\.test-module\./);
    for (const attr of ["Path=/", `Max-Age=${GATE_COOKIE_TTL_S}`, "HttpOnly", "Secure", "SameSite=None", "Partitioned"]) {
      assert.ok(decision.setCookie.includes(`; ${attr}`), attr);
    }
    const value = decision.setCookie.split(";")[0]!.slice(GATE_COOKIE.length + 1);
    assert.deepEqual(await verifyGateCookie(value, SECRET, MODULE, NOW), { ok: true, userId: USER, exp: NOW + GATE_COOKIE_TTL_S });

    const response = await moduleGate(req(`/desk?sp_gate=${token}`), options);
    assert.equal(response?.status, 302);
    assert.equal(response?.headers.get("location"), `${ORIGIN}/desk`);
    assert.match(response?.headers.get("set-cookie") ?? "", /Partitioned/);
    assert.equal(response?.headers.get("cache-control"), "no-store");
  });

  it("lets a request with a valid cookie through, among other cookies and copies", async () => {
    const good = await mintGateCookie(SECRET, MODULE, USER, NOW);
    const stale = await mintGateCookie(SECRET, MODULE, USER, NOW - GATE_COOKIE_TTL_S - 10);
    const cookie = `theme=dark; ${GATE_COOKIE}=${stale}; ${GATE_COOKIE}=${good}`;
    assert.deepEqual(await decideGate(req("/api/book", { headers: { cookie } }), options), { kind: "pass" });
    assert.deepEqual(await decideGate(req("/", { headers: { cookie } }), options), { kind: "pass" });
  });

  it("refuses a cookie for another module, and ignores a token on a write", async () => {
    const otherCookie = await mintGateCookie(SECRET, "other-module", USER, NOW);
    assert.deepEqual(await decideGate(req("/api/book", { headers: { cookie: `${GATE_COOKIE}=${otherCookie}` } }), options), { kind: "unauthorized" });
    const token = await mintGateToken(SECRET, MODULE, USER, NOW);
    assert.deepEqual(await decideGate(req(`/api/save?sp_gate=${token}`, { method: "POST" }), options), { kind: "unauthorized" });
  });

  it("sends a bare page visit to the Workstation login and answers a bare API call 401", async () => {
    const expired = await mintGateToken(SECRET, MODULE, USER, NOW - GATE_TOKEN_TTL_S - 1);
    for (const path of ["/", "/desk", `/desk?sp_gate=${expired}`, "/data/master-seed.json"]) {
      const response = await moduleGate(req(path), options);
      assert.equal(response?.status, 302, path);
      assert.equal(response?.headers.get("location"), WORKSTATION_LOGIN_URL, path);
    }
    const api = await moduleGate(req("/api/book"), options);
    assert.equal(api?.status, 401);
    assert.equal((await api?.json()).login, WORKSTATION_LOGIN_URL);
    assert.equal((await moduleGate(req("/api"), options))?.status, 401);
  });

  it("links out to the login from inside a frame instead of framing it", async () => {
    const response = await moduleGate(req("/desk", { headers: { "sec-fetch-dest": "iframe" } }), options);
    assert.equal(response?.status, 401);
    assert.match(response?.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await response!.text(), /target="_top"/);
  });
});

describe("server secrets", () => {
  it("matches a bearer token or a named header, never a blank secret", () => {
    assert.equal(carriesSecret(req("/", { headers: { authorization: "Bearer s3cret" } }), "s3cret"), true);
    assert.equal(carriesSecret(req("/", { headers: { "x-sync-token": "s3cret" } }), "s3cret", ["x-sync-token"]), true);
    assert.equal(carriesSecret(req("/", { headers: { "x-sync-token": "s3cret" } }), "s3cret"), false);
    assert.equal(carriesSecret(req("/", { headers: { authorization: "Bearer s3cret" } }), "other!"), false);
    assert.equal(carriesSecret(req("/", { headers: { authorization: "Bearer " } }), ""), false);
    assert.equal(carriesSecret(req("/"), undefined), false);
  });
});
