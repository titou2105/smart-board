import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createFileUsageCounter, createSupabaseUsageCounter } from "./usage";

describe("createFileUsageCounter (US-6.3)", () => {
  it("counts the calls of the day in the file, and starts again the next day", async () => {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "usage-")), "assistant-usage.json");
    let day = "2026-12-16";
    const counter = createFileUsageCounter(file, () => day);
    expect(await counter.take(2)).toBe(true);
    expect(await counter.take(2)).toBe(true);
    expect(await counter.take(2)).toBe(false);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ day: "2026-12-16", calls: 2 });
    day = "2026-12-17";
    expect(await counter.take(2)).toBe(true);
  });
});

describe("createSupabaseUsageCounter (US-6.3)", () => {
  const config = (token: string | undefined) => ({
    url: "https://x.supabase.co",
    access: { kind: "user" as const, publishableKey: "sb_publishable_x", getAccessToken: async () => token },
  });

  it("asks the database function, as the signed-in user", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("false", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await createSupabaseUsageCounter(config("jeton"), fetcher).take(30)).toBe(false);
    expect(calls[0].url).toBe("https://x.supabase.co/rest/v1/rpc/take_assistant_call");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ max_calls: 30 });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer jeton");
  });

  it("refuses without anybody signed in, without asking the database", async () => {
    const fetcher = (async () => {
      throw new Error("ne doit pas être appelé");
    }) as unknown as typeof fetch;
    expect(await createSupabaseUsageCounter(config(undefined), fetcher).take(30)).toBe(false);
  });

  it("fails rather than spend without a cap when the function is missing", async () => {
    const fetcher = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    await expect(createSupabaseUsageCounter(config("jeton"), fetcher).take(30)).rejects.toThrow(/003-assistant-usage/);
  });

  const owner = { url: "https://x.supabase.co", access: { kind: "owner" as const, secretKey: "sb_secret_x", ownerId: "owner-id" } };

  it("counts for the owner with the secret key, when nobody is signed in (US-7.7)", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("true", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await createSupabaseUsageCounter(owner, fetcher).take(30)).toBe(true);
    expect(calls[0].url).toBe("https://x.supabase.co/rest/v1/rpc/take_assistant_call_for");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ owner: "owner-id", max_calls: 30 });
    expect((calls[0].init.headers as Record<string, string>).apikey).toBe("sb_secret_x");
  });

  it("names the migration to run when the owner's function is missing (US-7.7)", async () => {
    const fetcher = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    await expect(createSupabaseUsageCounter(owner, fetcher).take(30)).rejects.toThrow(/006-daily-scan/);
  });
});
