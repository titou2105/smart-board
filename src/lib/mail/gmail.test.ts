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
  exchangeCode,
  getAccessToken,
  type GmailToken,
  type GmailTokenStore,
} from "./gmail-auth";
import { getMailReader } from "./index";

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
  });

  it("says to connect first when there is no token", async () => {
    await expect(getAccessToken(CLIENT, memoryStore(null))).rejects.toThrow(/mail:connect/);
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

  it("returns nothing for an empty inbox", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ resultSizeEstimate: 0 }));
    expect(await createGmailMailReader(async () => "token", fetchFn).listRecent()).toEqual([]);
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
