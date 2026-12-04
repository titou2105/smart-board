import { describe, expect, it, vi } from "vitest";
import { AuthError, createAuthClient } from "./gotrue";
import { codeChallengeFor, createCodeVerifier } from "./pkce";
import { authRequired, refreshFailureEndsSession, routeFor, tokenExpiresSoon } from "./session";

const config = { url: "https://demo.supabase.co", publishableKey: "sb_publishable_test" };
const linkOptions = { redirectTo: "http://localhost:3000/api/auth/confirm", codeChallenge: "challenge" };
const sessionBody = JSON.stringify({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 });

function lastCall(fetchFn: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchFn.mock.calls.at(-1) as unknown as [string, RequestInit];
  return { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
}

describe("createAuthClient", () => {
  it("asks for a magic link without creating an account", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    await createAuthClient(config, fetchFn).sendMagicLink("someone@example.com", linkOptions);
    const { url, headers, body } = lastCall(fetchFn);
    expect(url).toBe("https://demo.supabase.co/auth/v1/otp?redirect_to=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fconfirm");
    expect(headers.apikey).toBe("sb_publishable_test");
    expect(body).toEqual({
      email: "someone@example.com",
      create_user: false,
      code_challenge: "challenge",
      code_challenge_method: "s256",
    });
  });

  it("says when too many links were asked for", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 429 }));
    const error = await createAuthClient(config, fetchFn).sendMagicLink("a@b.c", linkOptions).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuthError);
    expect((error as AuthError).reason).toBe("rate_limited");
  });

  it("tells an unknown address apart from other refusals", async () => {
    const fetchFn = vi.fn(async () => new Response('{"msg":"Signups not allowed for otp"}', { status: 422 }));
    const error = await createAuthClient(config, fetchFn).sendMagicLink("x@y.z", linkOptions).catch((e: unknown) => e);
    expect((error as AuthError).reason).toBe("unknown_user");
  });

  it("trades the link's code and the verifier for a session", async () => {
    const fetchFn = vi.fn(async () => new Response(sessionBody, { status: 200 }));
    const session = await createAuthClient(config, fetchFn).exchangeCode("code123", "verifier");
    expect(session).toEqual({ accessToken: "new-access", refreshToken: "new-refresh" });
    expect(lastCall(fetchFn)).toMatchObject({
      url: "https://demo.supabase.co/auth/v1/token?grant_type=pkce",
      body: { auth_code: "code123", code_verifier: "verifier" },
    });
  });

  it("refuses a used or expired link", async () => {
    const fetchFn = vi.fn(async () => new Response('{"msg":"Token has expired or is invalid"}', { status: 403 }));
    const error = await createAuthClient(config, fetchFn).exchangeCode("old", "verifier").catch((e: unknown) => e);
    expect((error as AuthError).reason).toBe("invalid_link");
  });

  it("refreshes a session with the refresh token", async () => {
    const fetchFn = vi.fn(async () => new Response(sessionBody, { status: 200 }));
    await createAuthClient(config, fetchFn).refresh("old-refresh");
    expect(lastCall(fetchFn)).toMatchObject({
      url: "https://demo.supabase.co/auth/v1/token?grant_type=refresh_token",
      body: { refresh_token: "old-refresh" },
    });
  });

  it("signs out with the user's token", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    await createAuthClient(config, fetchFn).signOut("access");
    const { url, headers } = lastCall(fetchFn);
    expect(url).toBe("https://demo.supabase.co/auth/v1/logout?scope=local");
    expect(headers.Authorization).toBe("Bearer access");
  });

  it("reports a network failure", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const error = await createAuthClient(config, fetchFn).refresh("r").catch((e: unknown) => e);
    expect((error as AuthError).reason).toBe("unreachable");
  });

  it("reports a Supabase outage as unreachable, not as an expired session", async () => {
    const fetchFn = vi.fn(async () => new Response("bad gateway", { status: 502 }));
    const error = await createAuthClient(config, fetchFn).refresh("r").catch((e: unknown) => e);
    expect((error as AuthError).reason).toBe("unreachable");
  });

  it("reports a refused refresh token as expired", async () => {
    const fetchFn = vi.fn(async () => new Response('{"error_code":"refresh_token_already_used"}', { status: 400 }));
    const error = await createAuthClient(config, fetchFn).refresh("r").catch((e: unknown) => e);
    expect((error as AuthError).reason).toBe("expired");
  });
});

describe("refreshFailureEndsSession", () => {
  it("signs out only when Supabase refused the refresh token", () => {
    expect(refreshFailureEndsSession("expired")).toBe(true);
    expect(refreshFailureEndsSession("refused")).toBe(true);
    expect(refreshFailureEndsSession("unreachable")).toBe(false);
    expect(refreshFailureEndsSession("rate_limited")).toBe(false);
    expect(refreshFailureEndsSession(undefined)).toBe(false);
  });
});

describe("PKCE", () => {
  it("makes a random verifier and its standard S256 fingerprint", async () => {
    const verifier = createCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createCodeVerifier()).not.toBe(verifier);
    // Known pair from the PKCE standard (RFC 7636, appendix B).
    expect(await codeChallengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

/** A token whose payload only holds an expiry date (signature irrelevant here). */
function tokenExpiringAt(exp: number): string {
  const payload = btoa(JSON.stringify({ exp })).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `header.${payload}.signature`;
}

describe("tokenExpiresSoon", () => {
  it("is false well before the expiry and true within the margin", () => {
    expect(tokenExpiresSoon(tokenExpiringAt(10_000), 9_000)).toBe(false);
    expect(tokenExpiresSoon(tokenExpiringAt(10_000), 9_950)).toBe(true);
    expect(tokenExpiresSoon(tokenExpiringAt(10_000), 20_000)).toBe(true);
  });

  it("treats an unreadable token as expired", () => {
    expect(tokenExpiresSoon("garbage", 0)).toBe(true);
  });
});

describe("authRequired", () => {
  it("only asks to sign in for the real online tasks", () => {
    expect(authRequired("supabase")).toBe(true);
    expect(authRequired("mock")).toBe(false);
    expect(authRequired("file")).toBe(false);
    expect(authRequired(undefined)).toBe(false);
  });
});

describe("routeFor", () => {
  it("sends visitors without a session to the login page, and signed-in users away from it", () => {
    expect(routeFor("/", false)).toBe("to-login");
    expect(routeFor("/login", false)).toBe("continue");
    expect(routeFor("/login", true)).toBe("to-home");
    expect(routeFor("/", true)).toBe("continue");
  });
});
