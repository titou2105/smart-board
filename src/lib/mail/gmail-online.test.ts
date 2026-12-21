import { describe, expect, it, vi } from "vitest";
import { AuthRequiredError } from "@/core/task-repository";
import { readSupabaseConfig, readSupabaseUserConfig } from "@/lib/tasks/supabase-table";
import { GMAIL_READONLY_SCOPE, type GmailToken, type GmailTokenStore } from "./gmail-auth";
import {
  callbackUrl,
  finishGmailConnect,
  readGmailOAuthCookie,
  startGmailConnect,
} from "./gmail-web-connect";
import { createSupabaseTokenStore, fromTokenRow, toTokenRow } from "./supabase-token-store";
import { canConnectGmailInApp } from "./token-store";

// US-7.6: the Gmail connection kept in Supabase, and connected from the online app.

const userEnv = { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" };
const OWNER = "11111111-2222-3333-4444-555555555555";
const TOKEN: GmailToken = {
  refreshToken: "refresh-1",
  accessToken: "access-1",
  expiresAt: Date.parse("2026-12-21T10:00:00.000Z"),
  scope: GMAIL_READONLY_SCOPE,
};
const CLIENT = { clientId: "client-id", clientSecret: "client-secret" };
const ORIGIN = "https://smart-board.example";

function fakeFetch(...bodies: unknown[]) {
  const queue = [...bodies];
  return vi.fn(async () => new Response(JSON.stringify(queue.shift() ?? []), { status: 200 }));
}

function call(fetchFn: ReturnType<typeof vi.fn>, index: number) {
  const [url, init] = fetchFn.mock.calls[index] as unknown as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string>, body: init.body ? String(init.body) : undefined };
}

const userStore = (fetchFn: typeof fetch, token: string | null = "user-jwt") =>
  createSupabaseTokenStore(readSupabaseUserConfig(userEnv, async () => token ?? undefined), fetchFn);

function memoryStore(): GmailTokenStore & { saved: GmailToken | null } {
  return {
    saved: null,
    async load() {
      return this.saved;
    },
    async save(token) {
      this.saved = token;
    },
    async clear() {
      this.saved = null;
    },
  };
}

describe("createSupabaseTokenStore", () => {
  it("round-trips a token through its row", () => {
    expect(fromTokenRow(toTokenRow(TOKEN))).toEqual(TOKEN);
  });

  it("reads the signed-in user's row, or nothing when Gmail was never connected", async () => {
    const fetchFn = fakeFetch([toTokenRow(TOKEN)], []);
    const store = userStore(fetchFn);
    expect(await store.load()).toEqual(TOKEN);
    expect(await store.load()).toBeNull();
    const { url, headers } = call(fetchFn, 0);
    expect(url).toContain("/rest/v1/gmail_tokens?select=refresh_token,access_token,expires_at,scope");
    expect(url).not.toContain("user_id="); // RLS keeps the user to their own row
    expect(headers.Authorization).toBe("Bearer user-jwt");
  });

  it("replaces the row on save (one per account), without setting user_id for a signed-in user", async () => {
    const fetchFn = fakeFetch();
    await userStore(fetchFn).save(TOKEN);
    const { url, init, headers, body } = call(fetchFn, 0);
    expect(url).toContain("/rest/v1/gmail_tokens?on_conflict=user_id");
    expect(init.method).toBe("POST");
    expect(headers.Prefer).toContain("resolution=merge-duplicates");
    expect(JSON.parse(body!)).toMatchObject({ refresh_token: "refresh-1", expires_at: "2026-12-21T10:00:00.000Z" });
    expect(JSON.parse(body!)).not.toHaveProperty("user_id");
  });

  it("pins the owner's row with the secret key", async () => {
    const fetchFn = fakeFetch([], []);
    const store = createSupabaseTokenStore(
      readSupabaseConfig({ ...userEnv, SUPABASE_SECRET_KEY: "sb_secret_test", SUPABASE_OWNER_ID: OWNER }),
      fetchFn,
    );
    await store.save(TOKEN);
    await store.clear();
    expect(JSON.parse(call(fetchFn, 0).body!)).toMatchObject({ user_id: OWNER });
    expect(call(fetchFn, 1).url).toContain(`user_id=eq.${OWNER}`);
    expect(call(fetchFn, 1).init.method).toBe("DELETE");
  });

  it("sends the user to sign in when there is no session", async () => {
    await expect(userStore(fakeFetch(), null).load()).rejects.toBeInstanceOf(AuthRequiredError);
  });
});

describe("connecting Gmail from the app", () => {
  it("is offered only with real online tasks and MAIL_PROVIDER=gmail", () => {
    expect(canConnectGmailInApp({ DATA_PROVIDER: "supabase", MAIL_PROVIDER: "gmail" })).toBe(true);
    expect(canConnectGmailInApp({ DATA_PROVIDER: "file", MAIL_PROVIDER: "gmail" })).toBe(false); // npm run mail:connect
    expect(canConnectGmailInApp({ DATA_PROVIDER: "supabase", MAIL_PROVIDER: "mock" })).toBe(false);
    expect(canConnectGmailInApp({ MAIL_PROVIDER: "gmail" })).toBe(false); // demo
  });

  it("sends the user to Google with read-only rights, PKCE and a state kept in the cookie", () => {
    const { authUrl, cookie } = startGmailConnect(CLIENT, ORIGIN);
    const url = new URL(authUrl);
    const saved = readGmailOAuthCookie(cookie);
    expect(saved).not.toBeNull();
    expect(url.searchParams.get("scope")).toBe(GMAIL_READONLY_SCOPE);
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/gmail/callback`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe(saved!.state);
    expect(authUrl).not.toContain(saved!.verifier); // the secret stays in this browser's cookie
  });

  it("reads back only a well-formed cookie", () => {
    expect(readGmailOAuthCookie(undefined)).toBeNull();
    expect(readGmailOAuthCookie("abc.def")).toBeNull();
    expect(callbackUrl("http://localhost:3000/")).toBe("http://localhost:3000/api/gmail/callback");
  });

  it("swaps the code for a token and saves it when the state matches", async () => {
    const { authUrl, cookie } = startGmailConnect(CLIENT, ORIGIN);
    const state = new URL(authUrl).searchParams.get("state")!;
    const google = fakeFetch({ access_token: "access-2", expires_in: 3600, refresh_token: "refresh-2", scope: GMAIL_READONLY_SCOPE });
    const store = memoryStore();
    const outcome = await finishGmailConnect({
      params: new URLSearchParams({ code: "one-time-code", state }),
      cookie,
      origin: ORIGIN,
      client: CLIENT,
      store,
      fetchFn: google,
    });
    expect(outcome).toBe("connected");
    expect(store.saved).toMatchObject({ refreshToken: "refresh-2", accessToken: "access-2" });
    const sent = new URLSearchParams(call(google, 0).body);
    expect(sent.get("code_verifier")).toBe(readGmailOAuthCookie(cookie)!.verifier);
    expect(sent.get("redirect_uri")).toBe(`${ORIGIN}/api/gmail/callback`);
  });

  it("refuses an answer whose state does not match this browser's cookie (forged callback)", async () => {
    const { cookie } = startGmailConnect(CLIENT, ORIGIN);
    const google = fakeFetch();
    const store = memoryStore();
    const params = new URLSearchParams({ code: "stolen-code", state: "f".repeat(32) });
    expect(await finishGmailConnect({ params, cookie, origin: ORIGIN, client: CLIENT, store, fetchFn: google })).toBe("failed");
    expect(await finishGmailConnect({ params, cookie: undefined, origin: ORIGIN, client: CLIENT, store, fetchFn: google })).toBe("failed");
    expect(google).not.toHaveBeenCalled();
    expect(store.saved).toBeNull();
  });

  it("says cancelled when the user declined on Google's page", async () => {
    const store = memoryStore();
    const params = new URLSearchParams({ error: "access_denied" });
    expect(await finishGmailConnect({ params, cookie: undefined, origin: ORIGIN, client: CLIENT, store })).toBe("cancelled");
    expect(store.saved).toBeNull();
  });
});
