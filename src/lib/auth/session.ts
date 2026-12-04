/**
 * The rules of the signed-in session (US-5.2), with no Next.js import so they can be tested.
 * The two tokens live in httpOnly cookies: page scripts never see them, only this app's server does.
 */

export const ACCESS_COOKIE = "sb-access";
export const REFRESH_COOKIE = "sb-refresh";
/** The PKCE secret kept between "Recevoir le lien" and the click in the email (see pkce.ts). */
export const VERIFIER_COOKIE = "sb-verifier";
/** Supabase's emailed links expire after one hour: so does the secret. */
export const VERIFIER_MAX_AGE_SECONDS = 60 * 60;

/** How long the browser keeps the session without a visit. Supabase refresh tokens do not expire by default. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function sessionCookieOptions(production: boolean) {
  return {
    httpOnly: true, // page scripts cannot read the tokens
    sameSite: "lax" as const, // not sent along with requests from other sites
    secure: production, // HTTPS only online (localhost runs on plain HTTP)
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
  };
}

/** Sign-in only exists with the real online tasks. The demo (mock) and the local file stay open, with no account. */
export function authRequired(dataProvider: string | undefined): boolean {
  return dataProvider === "supabase";
}

/**
 * True when the access token is expired or about to be (within marginSeconds), so it should be refreshed.
 * It only reads the "exp" date inside the token without checking its signature: this is just a trigger.
 * Security comes from the database, which checks the signature on every request.
 */
export function tokenExpiresSoon(accessToken: string, nowSeconds: number, marginSeconds = 60): boolean {
  const exp = readExpiry(accessToken);
  return exp === undefined || exp - marginSeconds <= nowSeconds;
}

function readExpiry(jwt: string): number | undefined {
  const payload = jwt.split(".")[1];
  if (!payload) return undefined;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(base64)) as { exp?: unknown };
    return typeof exp === "number" ? exp : undefined;
  } catch {
    return undefined;
  }
}

/**
 * After a failed refresh, should the session be dropped? Only when Supabase explicitly refused the refresh token
 * (revoked, already used, expired). A network cut, an outage or a rate limit keeps the cookies: the next request
 * retries, instead of signing out someone who can only get ~2 sign-in emails an hour.
 */
export function refreshFailureEndsSession(reason: string | undefined): boolean {
  return reason === "expired" || reason === "refused";
}

/** Where the proxy sends a request, depending on whether a session exists. */
export type SessionRoute = "continue" | "to-login" | "to-home";

export function routeFor(pathname: string, signedIn: boolean): SessionRoute {
  const onLogin = pathname === "/login" || pathname.endsWith("/login");
  if (!signedIn) return onLogin ? "continue" : "to-login";
  return onLogin ? "to-home" : "continue";
}
