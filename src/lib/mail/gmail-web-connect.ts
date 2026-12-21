import { randomBytes } from "node:crypto";
import { buildAuthUrl, createPkcePair, exchangeCode, type GmailTokenStore, type GoogleClient } from "./gmail-auth";

/**
 * Connecting Gmail from the online app (US-7.6), in two steps, like npm run mail:connect but in the browser:
 * 1. /api/gmail/connect sends the user to Google's page; this browser keeps a one-time secret in an httpOnly cookie.
 * 2. Google sends the user back to /api/gmail/callback with a code; the code and the secret are swapped for tokens,
 *    saved on the server (Supabase). The tokens never reach the browser.
 * The Google client must be of type "Web application", with the callback address listed (see docs/gmail.md).
 */

/** The cookie that keeps the "state" and the PKCE secret between the two steps. */
export const GMAIL_OAUTH_COOKIE = "gmail-oauth";
/** Ten minutes to sign in on Google's page is plenty; after that, start again. */
export const GMAIL_OAUTH_MAX_AGE_SECONDS = 10 * 60;

export const GMAIL_CALLBACK_PATH = "/api/gmail/callback";

/** How the connection ended, shown on the board as a short message (?gmail=…). */
export type GmailConnectOutcome = "connected" | "cancelled" | "failed";

/** The address Google sends the user back to, on the same site as the request (localhost or Vercel). */
export function callbackUrl(origin: string): string {
  return origin.replace(/\/+$/, "") + GMAIL_CALLBACK_PATH;
}

export function gmailOAuthCookieOptions(production: boolean) {
  return {
    httpOnly: true, // page scripts cannot read the secret
    sameSite: "lax" as const, // still sent when Google sends the user back (a plain link, top-level)
    secure: production,
    maxAge: GMAIL_OAUTH_MAX_AGE_SECONDS,
    path: "/api/gmail", // only the two routes ever see it
  };
}

/** Step 1: the Google link, and the cookie value to keep in this browser ("state.verifier"). */
export function startGmailConnect(client: GoogleClient, origin: string): { authUrl: string; cookie: string } {
  const { verifier, challenge } = createPkcePair();
  // A random "state" proves the answer comes from the sign-in this browser started (no forged callback).
  const state = randomBytes(16).toString("hex");
  const authUrl = buildAuthUrl({ clientId: client.clientId, redirectUri: callbackUrl(origin), codeChallenge: challenge, state });
  return { authUrl, cookie: `${state}.${verifier}` };
}

/** Reads the cookie back; null when it is missing or not in the expected shape. */
export function readGmailOAuthCookie(value: string | undefined): { state: string; verifier: string } | null {
  const match = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
  return match ? { state: match[1], verifier: match[2] } : null;
}

/**
 * Step 2: checks Google's answer against this browser's cookie, swaps the code for tokens, saves them.
 * Errors from the store (e.g. the session expired) are left to the route, which sends the user to sign in.
 */
export async function finishGmailConnect(options: {
  params: URLSearchParams;
  cookie: string | undefined;
  origin: string;
  client: GoogleClient;
  store: GmailTokenStore;
  fetchFn?: typeof fetch;
}): Promise<GmailConnectOutcome> {
  const { params } = options;
  // The user clicked "Cancel" on Google's page (error=access_denied): nothing to save, nothing broken.
  if (params.get("error")) return "cancelled";
  const saved = readGmailOAuthCookie(options.cookie);
  const code = params.get("code");
  if (!saved || !code || params.get("state") !== saved.state) return "failed";

  const token = await exchangeCode(
    { ...options.client, code, codeVerifier: saved.verifier, redirectUri: callbackUrl(options.origin) },
    options.fetchFn,
  );
  await options.store.save(token);
  return "connected";
}
