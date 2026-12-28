import { describe, expect, it, vi } from "vitest";
import { TaskSourceError } from "@/core/task-repository";
import { readSupabaseConfig, readSupabaseUserConfig } from "@/lib/tasks/supabase-table";
import { createSupabaseScanLog } from "./supabase-scan-log";

const OWNER = "11111111-2222-3333-4444-555555555555";
const SCAN = { scannedAt: "2026-12-28T05:03:00.000Z", read: 18, analysed: 3, added: 1 };
const url = "https://demo.supabase.co";
const userConfig = readSupabaseUserConfig({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" }, async () => "user-jwt");
const ownerConfig = readSupabaseConfig({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "sb_secret_test", SUPABASE_OWNER_ID: OWNER });

const answering = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("createSupabaseScanLog (US-17.3)", () => {
  it("reads the signed-in user's last scan, or null when there is none", async () => {
    const row = { scanned_at: "2026-12-28T05:03:00+00:00", read_count: 18, analysed_count: 3, proposed_count: 1 };
    expect(await createSupabaseScanLog(userConfig, answering([row])).load()).toEqual(SCAN);
    expect(await createSupabaseScanLog(userConfig, answering([])).load()).toBeNull();
  });

  it("replaces the owner's row with a date and numbers only, never an email's content", async () => {
    const fetchFn = answering(null);
    const withExtra = { ...SCAN, subject: "Facture" };
    await createSupabaseScanLog(ownerConfig, fetchFn).save(withExtra);
    const [calledUrl, init] = fetchFn.mock.calls[0];
    expect(calledUrl).toBe(`${url}/rest/v1/mail_scans?on_conflict=user_id`);
    expect(new Headers(init?.headers).get("Prefer")).toContain("resolution=merge-duplicates");
    expect(JSON.parse(String(init?.body))).toEqual({
      user_id: OWNER,
      scanned_at: SCAN.scannedAt,
      read_count: 18,
      analysed_count: 3,
      proposed_count: 1,
    });
  });

  it("never writes with a user's session", async () => {
    const fetchFn = answering(null);
    await expect(createSupabaseScanLog(userConfig, fetchFn).save(SCAN)).rejects.toThrow(/relevé automatique/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("reports a missing table as an error, which the inbox ignores", async () => {
    const missing = answering({ message: "Could not find the table 'public.mail_scans'" }, 404);
    await expect(createSupabaseScanLog(userConfig, missing).load()).rejects.toThrow(TaskSourceError);
  });
});
