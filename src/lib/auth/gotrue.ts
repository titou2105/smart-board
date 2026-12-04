/**
 * Supabase Auth ("GoTrue") reached with plain fetch, like the tasks table (no supabase-js, see docs/decisions.md).
 * Four calls are enough for a magic link: send it, check it, extend the session, end it.
 * No Next.js import here, so it is tested with a fake fetch.
 */

export interface AuthConfig {
  url: string; // SUPABASE_URL, without trailing slash
  publishableKey: string; // public by design: what a visitor may do is decided by the security rules
}

/** What Supabase gives back once signed in. Kept in two httpOnly cookies (see session.ts). */
export interface Session {
  accessToken: string; // short-lived (1 h): proves who the user is to the database
  refreshToken: string; // single use: trades for a new pair before the access token expires
}

/** Why a call failed, so the screen can say something useful. */
export type AuthErrorReason = "rate_limited" | "unknown_user" | "invalid_link" | "expired" | "unreachable" | "refused";

export class AuthError extends Error {
  constructor(readonly reason: AuthErrorReason, message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AuthClient {
  /**
   * Emails a sign-in link. Only to existing accounts: sign-ups are closed (create_user: false).
   * The link comes back to redirectTo with a one-time "code" (PKCE flow, see pkce.ts).
   */
  sendMagicLink(email: string, options: { redirectTo: string; codeChallenge: string }): Promise<void>;
  /** Trades the link's code, plus the verifier kept by this browser, for a session. */
  exchangeCode(code: string, codeVerifier: string): Promise<Session>;
  /** Trades the refresh token for a fresh session. */
  refresh(refreshToken: string): Promise<Session>;
  /** Ends the session on Supabase's side (the cookies are removed by the caller). */
  signOut(accessToken: string): Promise<void>;
}

export function createAuthClient(config: AuthConfig, fetchFn: typeof fetch = fetch): AuthClient {
  async function post(path: string, body: unknown, accessToken?: string): Promise<Response> {
    const headers: Record<string, string> = { apikey: config.publishableKey, "Content-Type": "application/json" };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await fetchFn(`${config.url}/auth/v1${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        cache: "no-store",
      });
    } catch {
      throw new AuthError("unreachable", "Impossible de joindre Supabase.");
    }
  }

  async function toSession(response: Response, failure: AuthErrorReason): Promise<Session> {
    if (!response.ok) throw await errorFrom(response, failure);
    const data = (await response.json()) as { access_token?: unknown; refresh_token?: unknown };
    if (typeof data.access_token !== "string" || typeof data.refresh_token !== "string") {
      throw new AuthError("refused", "Réponse de Supabase incomplète.");
    }
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  }

  return {
    async sendMagicLink(email, { redirectTo, codeChallenge }) {
      const response = await post(`/otp?redirect_to=${encodeURIComponent(redirectTo)}`, {
        email,
        create_user: false,
        code_challenge: codeChallenge,
        code_challenge_method: "s256",
      });
      // 422 "Signups not allowed for otp": no account with this address, and sign-ups are closed.
      if (response.status === 422) throw new AuthError("unknown_user", "Aucun compte avec cette adresse.");
      if (!response.ok) throw await errorFrom(response, "refused");
    },
    async exchangeCode(code, codeVerifier) {
      return toSession(await post("/token?grant_type=pkce", { auth_code: code, code_verifier: codeVerifier }), "invalid_link");
    },
    async refresh(refreshToken) {
      return toSession(await post("/token?grant_type=refresh_token", { refresh_token: refreshToken }), "expired");
    },
    async signOut(accessToken) {
      // "local": only this browser's session; an expired token is fine, the cookies go anyway.
      await post("/logout?scope=local", {}, accessToken);
    },
  };
}

async function errorFrom(response: Response, fallback: AuthErrorReason): Promise<AuthError> {
  const text = await response.text();
  if (response.status === 429) return new AuthError("rate_limited", "Trop de demandes : réessaie dans une minute.");
  // A server failure says nothing about the link or the session: it is Supabase being down, not a refusal.
  if (response.status >= 500) return new AuthError("unreachable", `Supabase Auth est indisponible (erreur ${response.status}).`);
  return new AuthError(fallback, `Supabase Auth a refusé la demande (erreur ${response.status}) : ${text.slice(0, 200)}`);
}
