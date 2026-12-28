import { describe, expect, it, vi } from "vitest";
import { MailAccessError } from "@/core/mail";
import type { LastMailScan } from "@/core/mail-scan";
import type { TaskProposal } from "@/core/proposal";
import { isCronRequest, runDailyScan, withFreshAccess, type DailyScanParts } from "./daily-scan";
import type { GmailToken } from "./gmail-auth";
import { createMockMailReader } from "./mock";

const NOW = new Date("2026-12-23T05:00:00.000Z");
const SECRET = "abcdefgh12345678";
const token: GmailToken = { refreshToken: "old", accessToken: "key", expiresAt: NOW.getTime() + 1_800_000, scope: "gmail.readonly" };
const online = { DATA_PROVIDER: "supabase", VERCEL: "1", LLM_PROVIDER: "claude", MAIL_PROVIDER: "gmail" };

/** Sample emails, a detector that finds a task in m03, and an inbox kept in memory. */
function fakeParts(overrides: Partial<DailyScanParts> = {}) {
  const saved: TaskProposal[] = [];
  const scanned: string[] = [];
  const remembered: LastMailScan[] = [];
  const parts = {
    reader: createMockMailReader(() => NOW),
    proposals: {
      list: async () => saved,
      remove: async () => {},
      restore: async () => {},
      add: async (proposals: TaskProposal[], ids: string[] = []) => {
        saved.push(...proposals);
        scanned.push(...ids);
        return proposals.length;
      },
      scannedMailIds: async () => scanned,
    },
    detector: { detect: vi.fn(async () => [{ mailId: "m03", title: "Payer la facture", description: "84,20 €.", dueDate: "" }]) },
    tokenStore: { load: async (): Promise<GmailToken | null> => token, save: async () => {}, clear: vi.fn(async () => {}) },
    scanLog: { load: async () => null, save: async (scan: LastMailScan) => void remembered.push(scan) },
    ...overrides,
  };
  return { parts, saved, scanned, remembered };
}

describe("isCronRequest (US-7.7)", () => {
  it("accepts only the exact secret", () => {
    expect(isCronRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isCronRequest(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isCronRequest(SECRET, SECRET)).toBe(false);
    expect(isCronRequest(null, SECRET)).toBe(false);
  });

  it("refuses everything when the secret is missing or too short", () => {
    expect(isCronRequest("Bearer undefined", undefined)).toBe(false);
    expect(isCronRequest("Bearer ", "")).toBe(false);
    expect(isCronRequest("Bearer court", "court")).toBe(false);
  });
});

describe("runDailyScan (US-7.7)", () => {
  it("drops the proposals of the unread emails, and never analyses an email twice", async () => {
    const { parts, saved, scanned } = fakeParts();
    const first = await runDailyScan(online, NOW, () => parts);
    expect(first).toEqual({ status: "done", read: 18, analysed: 18, added: 1 });
    expect(saved.map((proposal) => proposal.id)).toEqual(["mail-m03"]);
    expect(scanned).not.toContain("m01"); // already opened in the mailbox

    const second = await runDailyScan(online, NOW, () => parts);
    expect(second).toEqual({ status: "done", read: 18, analysed: 0, added: 0 });
    expect(parts.detector.detect).toHaveBeenCalledTimes(1);
  });

  it("remembers the date and the numbers of a successful scan, nothing from the emails (US-17.3)", async () => {
    const { parts, remembered } = fakeParts();
    await runDailyScan(online, NOW, () => parts);
    expect(remembered).toEqual([{ scannedAt: NOW.toISOString(), read: 18, analysed: 18, added: 1 }]);
  });

  it("still succeeds when its result cannot be saved, e.g. table missing (US-17.3)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const save = async () => {
      throw new Error("table absente");
    };
    const { parts, saved } = fakeParts({ scanLog: { load: async () => null, save } });
    expect(await runDailyScan(online, NOW, () => parts)).toMatchObject({ status: "done", added: 1 });
    expect(saved).toHaveLength(1);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it("forgets the dead Gmail connection, so the app shows it", async () => {
    const reader = {
      listRecent: async () => {
        throw new MailAccessError("connexion expirée");
      },
    };
    const { parts, remembered } = fakeParts({ reader });
    expect(await runDailyScan(online, NOW, () => parts)).toEqual({ status: "mailDisconnected" });
    expect(remembered).toEqual([]);
    expect(parts.tokenStore.clear).toHaveBeenCalledTimes(1);
    expect(parts.detector.detect).not.toHaveBeenCalled();
  });

  it("keeps a connection made again during the scan", async () => {
    let saved = token;
    const reader = {
      listRecent: async () => {
        saved = { ...token, refreshToken: "new" };
        throw new MailAccessError("connexion expirée");
      },
    };
    const tokenStore = { load: async () => saved, save: async () => {}, clear: vi.fn(async () => {}) };
    const { parts } = fakeParts({ reader, tokenStore });
    expect(await runDailyScan(online, NOW, () => parts)).toEqual({ status: "mailDisconnected" });
    expect(tokenStore.clear).not.toHaveBeenCalled();
  });

  it("asks Google for a new access key instead of trusting the saved one", async () => {
    const { parts } = fakeParts();
    expect(await withFreshAccess(parts.tokenStore).load()).toEqual({ ...token, expiresAt: 0 });
  });

  it("keeps the connection and marks nothing as analysed when something else fails", async () => {
    const detector = {
      detect: async () => {
        throw new Error("API en panne");
      },
    };
    const { parts, scanned, remembered } = fakeParts({ detector });
    await expect(runDailyScan(online, NOW, () => parts)).rejects.toThrow(/en panne/);
    expect(parts.tokenStore.clear).not.toHaveBeenCalled();
    expect(scanned).toEqual([]);
    expect(remembered).toEqual([]);
  });

  it("does nothing on the demo, with the local file, or without the paid assistant", async () => {
    const build = vi.fn();
    for (const env of [{}, { ...online, DATA_PROVIDER: "mock" }, { ...online, DATA_PROVIDER: "file" }, { ...online, LLM_PROVIDER: "" }]) {
      expect(await runDailyScan(env, NOW, build)).toEqual({ status: "unavailable" });
    }
    expect(build).not.toHaveBeenCalled();
  });

  it("says which variable is missing", async () => {
    await expect(runDailyScan({ ...online, SUPABASE_URL: "https://x.supabase.co" }, NOW)).rejects.toThrow(/SUPABASE_SECRET_KEY/);
  });
});
