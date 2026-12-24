import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createGmailMailReader, decodeEntities, toMail } from "./gmail";
import {
  GMAIL_READONLY_SCOPE,
  buildAuthUrl,
  createFileTokenStore,
  createPkcePair,
  disconnectGmail,
  exchangeCode,
  getAccessToken,
  type GmailToken,
  type GmailTokenStore,
} from "./gmail-auth";
import { getMailReader } from "./index";
import { MailAccessError } from "@/core/mail";

/** A fake fetch that answers with the given JSON (no network, no Google account). */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function memoryStore(initial: GmailToken | null): GmailTokenStore & { saved: GmailToken | null } {
  return {
    saved: initial,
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

const CLIENT = { clientId: "id.apps.googleusercontent.com", clientSecret: "secret" };

describe("Gmail OAuth", () => {
  it("asks only for gmail.readonly, with PKCE and a refresh token", () => {
    const { challenge } = createPkcePair();
    const url = new URL(
      buildAuthUrl({ clientId: CLIENT.clientId, redirectUri: "http://127.0.0.1:5000", codeChallenge: challenge, state: "s" }),
    );
    expect(url.searchParams.get("scope")).toBe(GMAIL_READONLY_SCOPE);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
  });

  it("refuses a token that grants more than reading", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: `${GMAIL_READONLY_SCOPE} https://mail.google.com/` }),
    );
    await expect(
      exchangeCode({ ...CLIENT, code: "c", codeVerifier: "v", redirectUri: "http://127.0.0.1" }, fetchFn),
    ).rejects.toThrow(/Droits inattendus/);
  });

  it("reuses a valid access token without calling Google", async () => {
    const store = memoryStore({ refreshToken: "r", accessToken: "valid", expiresAt: 10_000_000, scope: GMAIL_READONLY_SCOPE });
    const fetchFn = vi.fn();
    expect(await getAccessToken(CLIENT, store, fetchFn, () => 0)).toBe("valid");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refreshes an expired access token and saves it", async () => {
    const store = memoryStore({ refreshToken: "r", accessToken: "old", expiresAt: 0, scope: GMAIL_READONLY_SCOPE });
    const fetchFn = vi.fn(async () => jsonResponse({ access_token: "new", expires_in: 3600, scope: GMAIL_READONLY_SCOPE }));
    expect(await getAccessToken(CLIENT, store, fetchFn, () => 1000)).toBe("new");
    expect(store.saved).toMatchObject({ refreshToken: "r", accessToken: "new", expiresAt: 3_601_000 });
  });

  it("explains how to reconnect when Google revoked the connection", async () => {
    const store = memoryStore({ refreshToken: "r", accessToken: "old", expiresAt: 0, scope: GMAIL_READONLY_SCOPE });
    const fetchFn = vi.fn(async () => jsonResponse({ error: "invalid_grant" }, 400));
    await expect(getAccessToken(CLIENT, store, fetchFn)).rejects.toThrow(/npm run mail:connect/);
    // A MailAccessError, so the inbox shows "reconnect Gmail" instead of "try again" (US-7.3).
    await expect(getAccessToken(CLIENT, store, fetchFn)).rejects.toBeInstanceOf(MailAccessError);
  });

  it("says to connect first when there is no token", async () => {
    await expect(getAccessToken(CLIENT, memoryStore(null))).rejects.toThrow(/mail:connect/);
    await expect(getAccessToken(CLIENT, memoryStore(null))).rejects.toBeInstanceOf(MailAccessError);
  });

  it("keeps the token in a local file", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "gmail-")), "token.json");
    const store = createFileTokenStore(path);
    expect(await store.load()).toBeNull();
    const token = { refreshToken: "r", accessToken: "a", expiresAt: 1, scope: GMAIL_READONLY_SCOPE };
    await store.save(token);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(token);
  });
});

describe("Gmail disconnect (US-8.3)", () => {
  const TOKEN: GmailToken = { refreshToken: "refresh", accessToken: "a", expiresAt: 0, scope: GMAIL_READONLY_SCOPE };

  it("revokes the refresh token at Google, then deletes the stored token", async () => {
    const store = memoryStore({ ...TOKEN });
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("", { status: 200 }));
    expect(await disconnectGmail(store, fetchFn)).toBe("revoked");
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/revoke");
    expect(String(init?.body)).toBe("token=refresh");
    expect(store.saved).toBeNull();
  });

  it("still deletes the token when Google says it is already revoked or expired", async () => {
    const store = memoryStore({ ...TOKEN });
    const fetchFn = vi.fn(async () => jsonResponse({ error: "invalid_token" }, 400));
    expect(await disconnectGmail(store, fetchFn)).toBe("already-revoked");
    expect(store.saved).toBeNull();
  });

  it("keeps the token when Google cannot be reached, so the user can retry", async () => {
    const store = memoryStore({ ...TOKEN });
    const fetchFn = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(disconnectGmail(store, fetchFn)).rejects.toThrow(/Google injoignable/);
    expect(store.saved).not.toBeNull();
  });

  it("keeps the token when Google refuses for another reason", async () => {
    const store = memoryStore({ ...TOKEN });
    const fetchFn = vi.fn(async () => jsonResponse({ error: "server_error" }, 503));
    await expect(disconnectGmail(store, fetchFn)).rejects.toThrow(/server_error/);
    expect(store.saved).not.toBeNull();
  });

  it("does nothing when Gmail is not connected", async () => {
    const fetchFn = vi.fn();
    expect(await disconnectGmail(memoryStore(null), fetchFn)).toBe("not-connected");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("deletes the token file", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "gmail-")), "token.json");
    const store = createFileTokenStore(path);
    await store.save({ ...TOKEN });
    await store.clear();
    expect(await store.load()).toBeNull();
    await store.clear(); // a second time: no error
  });
});

describe("Gmail MailReader", () => {
  it("turns a Gmail message into a Mail", () => {
    expect(
      toMail({
        id: "m1",
        threadId: "t1",
        snippet: "Rappel : l&#39;assurance &amp; la mutuelle",
        internalDate: "1764500000000",
        payload: { headers: [{ name: "From", value: "Banque <contact@banque.fr>" }, { name: "subject", value: "Échéance" }] },
      }),
    ).toEqual({
      id: "m1",
      from: "Banque <contact@banque.fr>",
      subject: "Échéance",
      receivedAt: new Date(1764500000000).toISOString(),
      snippet: "Rappel : l'assurance & la mutuelle",
      url: "https://mail.google.com/mail/u/0/#all/t1",
    });
  });

  it("decodes the HTML entities of snippets", () => {
    expect(decodeEntities("&quot;Oui&quot; &lt;3 &#x2019;")).toBe('"Oui" <3 ’');
  });

  it("leaves an impossible character code as it is instead of failing the whole scan", () => {
    expect(decodeEntities("a &#99999999; b &#xFFFFFFF; c")).toBe("a &#99999999; b &#xFFFFFFF; c");
  });

  it("lists the latest inbox emails, newest first, in read-only metadata format", async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      urls.push(url);
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token");
      if (url.includes("/messages?")) return jsonResponse({ messages: [{ id: "old" }, { id: "new" }] });
      const id = url.includes("/old?") ? "old" : "new";
      return jsonResponse({ id, internalDate: id === "old" ? "1000" : "2000", snippet: id, payload: { headers: [] } });
    });
    const mails = await createGmailMailReader(async () => "token", fetchFn).listRecent(2);
    expect(mails.map((mail) => mail.id)).toEqual(["new", "old"]);
    expect(urls[0]).toContain("maxResults=2");
    expect(urls[0]).toContain("labelIds=INBOX");
    expect(urls.slice(1).every((url) => url.includes("format=metadata"))).toBe(true);
  });

  it("asks Gmail for the unread emails only when told to (US-7.7)", async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      urls.push(String(input));
      return jsonResponse({ resultSizeEstimate: 0 });
    });
    const reader = createGmailMailReader(async () => "token", fetchFn);
    await reader.listRecent();
    await reader.listRecent(undefined, { unreadOnly: true });
    const labels = urls.map((url) => new URL(url).searchParams.getAll("labelIds"));
    expect(labels).toEqual([["INBOX"], ["INBOX", "UNREAD"]]);
  });

  it("returns nothing for an empty inbox", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ resultSizeEstimate: 0 }));
    expect(await createGmailMailReader(async () => "token", fetchFn).listRecent()).toEqual([]);
  });

  it("says to reconnect when Gmail refuses the access token (US-7.3)", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: { code: 401 } }, 401));
    await expect(createGmailMailReader(async () => "token", fetchFn).listRecent()).rejects.toBeInstanceOf(
      MailAccessError,
    );
  });

  it("skips an email deleted between the list and its reading", async () => {
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/messages?")) return jsonResponse({ messages: [{ id: "gone" }, { id: "kept" }] });
      if (url.includes("/gone?")) return jsonResponse({ error: { code: 404 } }, 404);
      return jsonResponse({ id: "kept", internalDate: "1000", snippet: "", payload: { headers: [] } });
    });
    const mails = await createGmailMailReader(async () => "token", fetchFn).listRecent();
    expect(mails.map((mail) => mail.id)).toEqual(["kept"]);
  });

  it("keeps other Gmail failures as plain errors", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: { code: 500 } }, 500));
    const failure = createGmailMailReader(async () => "token", fetchFn).listRecent();
    await expect(failure).rejects.toThrow(/500/);
    await expect(failure).rejects.not.toBeInstanceOf(MailAccessError);
  });
});

describe("getMailReader with MAIL_PROVIDER=gmail", () => {
  it("asks for the Google keys when they are missing", () => {
    expect(() => getMailReader({ DATA_PROVIDER: "file", MAIL_PROVIDER: "gmail" })).toThrow(/GOOGLE_CLIENT_ID/);
  });

  it("builds the Gmail reader when the keys are set", () => {
    const reader = getMailReader({ DATA_PROVIDER: "file", MAIL_PROVIDER: "gmail", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" });
    expect(typeof reader.listRecent).toBe("function");
  });

  it("still uses the sample emails in the demo", async () => {
    const reader = getMailReader({ DATA_PROVIDER: "mock", MAIL_PROVIDER: "gmail" });
    expect((await reader.listRecent(1))[0].url).not.toContain("mail.google.com");
  });
});
