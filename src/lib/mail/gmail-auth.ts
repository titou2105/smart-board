import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { MailAccessError } from "@/core/mail";

// Google OAuth for Gmail, with plain fetch (no SDK: three HTTP calls do not need a 100 MB package).
// Server-side and scripts only: the token never leaves this machine and never reaches the browser.

/** The only permission the app asks for: read emails. No sending, no deleting, no settings. */
export const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/** Where the token is kept by default: a local file, ignored by git (the online app keeps it in Supabase, see supabase-token-store.ts). */
export const DEFAULT_GMAIL_TOKEN_FILE = "data/gmail-token.json";

/** The OAuth client created in Google Cloud ("Desktop app" type), read from .env.local. */
export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

/** What is saved after the user connects. No password: only tokens Google can revoke at any time. */
export interface GmailToken {
  /** Long-lived key used to get new access tokens (expires after 7 days while the Google app is in "Testing"). */
  refreshToken: string;
  /** Short-lived key (about 1 hour) sent with each Gmail request. */
  accessToken: string;
  /** When accessToken stops working, in milliseconds since 1970. */
  expiresAt: number;
  /** The permission Google actually granted. */
  scope: string;
}

/** Where the token lives. A file today; an interface so Supabase can replace it (US-5.1). */
export interface GmailTokenStore {
  load(): Promise<GmailToken | null>;
  save(token: GmailToken): Promise<void>;
  /** Forgets the token (US-8.3). Does nothing if there is none. */
  clear(): Promise<void>;
}

type Fetch = typeof fetch;

/** Reads the Google client from the environment, with a clear message if it is missing. */
export function readGoogleClient(env: Record<string, string | undefined>): GoogleClient {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET manquent dans .env.local (voir .env.example et docs/gmail.md).",
    );
  }
  return { clientId, clientSecret };
}

export function createFileTokenStore(path = DEFAULT_GMAIL_TOKEN_FILE): GmailTokenStore {
  return {
    async load() {
      try {
        return JSON.parse(await readFile(path, "utf8")) as GmailToken;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async save(token) {
      await mkdir(dirname(path), { recursive: true });
      // 0o600: only the current user may read it (ignored on Windows, useful elsewhere).
      await writeFile(path, JSON.stringify(token, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    },
    async clear() {
      // force: no error if the file is already gone.
      await rm(path, { force: true });
    },
  };
}

/**
 * PKCE: a one-time secret ("verifier") and its fingerprint ("challenge").
 * The fingerprint goes in the sign-in link, the secret in the code exchange,
 * so a code stolen on the way back is useless to anyone else.
 */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** The Google sign-in link, asking only for gmail.readonly. */
export function buildAuthUrl(options: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: "code",
    scope: GMAIL_READONLY_SCOPE,
    // offline + consent: Google returns a refresh token, so the user does not sign in every hour.
    access_type: "offline",
    prompt: "consent",
    code_challenge: options.codeChallenge,
    code_challenge_method: "S256",
    state: options.state,
  });
  return `${AUTH_URL}?${params}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
}

async function postToken(body: Record<string, string>, fetchFn: Fetch): Promise<TokenResponse> {
  const response = await fetchFn(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const data = (await response.json()) as TokenResponse & { error?: string; error_description?: string };
  if (!response.ok) {
    if (data.error === "invalid_grant") {
      throw new MailAccessError(
        "Connexion Gmail expirée ou révoquée (en mode Testing, Google la coupe après 7 jours). Relance : npm run mail:connect",
      );
    }
    throw new Error(`Google a refusé la demande de jeton : ${data.error ?? response.status} ${data.error_description ?? ""}`.trim());
  }
  return data;
}

/** Refuses any token that grants more than reading emails. */
function assertReadonlyScope(scope: string): void {
  const granted = scope.split(" ").filter(Boolean);
  if (granted.length !== 1 || granted[0] !== GMAIL_READONLY_SCOPE) {
    throw new Error(`Droits inattendus accordés par Google : "${scope}". Seul ${GMAIL_READONLY_SCOPE} est accepté.`);
  }
}

/** Swaps the one-time code from the sign-in page for tokens. */
export async function exchangeCode(
  options: GoogleClient & { code: string; codeVerifier: string; redirectUri: string },
  fetchFn: Fetch = fetch,
  now: () => number = Date.now,
): Promise<GmailToken> {
  const data = await postToken(
    {
      client_id: options.clientId,
      client_secret: options.clientSecret,
      code: options.code,
      code_verifier: options.codeVerifier,
      redirect_uri: options.redirectUri,
      grant_type: "authorization_code",
    },
    fetchFn,
  );
  assertReadonlyScope(data.scope);
  if (!data.refresh_token) throw new Error("Google n'a pas renvoyé de refresh token. Relance : npm run mail:connect");
  return {
    refreshToken: data.refresh_token,
    accessToken: data.access_token,
    expiresAt: now() + data.expires_in * 1000,
    scope: data.scope,
  };
}

/**
 * Gives a working access token: the saved one if it is still valid for a minute,
 * otherwise a fresh one obtained with the refresh token (and saved).
 */
export async function getAccessToken(
  client: GoogleClient,
  store: GmailTokenStore,
  fetchFn: Fetch = fetch,
  now: () => number = Date.now,
): Promise<string> {
  const token = await store.load();
  if (!token) throw new MailAccessError("Gmail n'est pas connecté. Lance d'abord : npm run mail:connect");
  if (token.expiresAt - 60_000 > now()) return token.accessToken;

  const data = await postToken(
    {
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: token.refreshToken,
      grant_type: "refresh_token",
    },
    fetchFn,
  );
  assertReadonlyScope(data.scope);
  const refreshed: GmailToken = {
    refreshToken: data.refresh_token ?? token.refreshToken,
    accessToken: data.access_token,
    expiresAt: now() + data.expires_in * 1000,
    scope: data.scope,
  };
  await store.save(refreshed);
  return refreshed.accessToken;
}

/** What happened when disconnecting, so the script can say it plainly. */
export type DisconnectResult = "revoked" | "already-revoked" | "not-connected";

/**
 * Cuts the Gmail connection (US-8.3): asks Google to revoke the access, then deletes the stored token.
 * Revoking the refresh token cancels the whole grant (access tokens included).
 * If Google cannot be reached, the token is kept on purpose: without it, the access could no longer
 * be revoked from here. The user just runs the command again.
 */
export async function disconnectGmail(store: GmailTokenStore, fetchFn: Fetch = fetch): Promise<DisconnectResult> {
  const token = await store.load();
  if (!token) return "not-connected";

  let response: Response;
  try {
    response = await fetchFn(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: token.refreshToken }),
    });
  } catch {
    throw new Error("Google injoignable : l'accès n'a pas été révoqué et le jeton est conservé. Réessaie : npm run mail:disconnect");
  }

  // invalid_token: the token was already dead (7-day expiry in Testing, or revoked on myaccount.google.com).
  const data = response.ok ? {} : ((await response.json().catch(() => ({}))) as { error?: string });
  const alreadyRevoked = !response.ok && data.error === "invalid_token";
  if (!response.ok && !alreadyRevoked) {
    throw new Error(
      `Google a refusé la révocation (${data.error ?? response.status}) : le jeton est conservé. Réessaie : npm run mail:disconnect`,
    );
  }

  await store.clear();
  return alreadyRevoked ? "already-revoked" : "revoked";
}
