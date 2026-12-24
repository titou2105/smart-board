import { describe, expect, it } from "vitest";
import { AssistantError, InvalidAssistantReplyError } from "@/core/assistant";
import type { ClaudeCodeRunner } from "@/lib/assistant/claude-code";
import { createMockMailReader } from "@/lib/mail/mock";
import { buildSampleMails } from "@/mocks/mails";
import { createClaudeCodeDetector } from "./claude-code";
import { getMailTaskDetector, isMailScanAvailable } from "./index";

// Monday 14 December 2026, 10:00 in Paris.
const NOW = () => new Date("2026-12-14T09:00:00Z");

function fakeClaude(envelope: unknown) {
  const calls: { args: string[]; input: string }[] = [];
  const run: ClaudeCodeRunner = async (args, input) => {
    calls.push({ args, input });
    return JSON.stringify(envelope);
  };
  return { run, calls };
}

describe("createClaudeCodeDetector", () => {
  it("sends the emails once and keeps the checked tasks", async () => {
    const mails = await createMockMailReader(NOW).listRecent();
    const { run, calls } = fakeClaude({
      is_error: false,
      structured_output: { tasks: [{ mailId: "m03", title: "Payer la facture", description: "84,20 €.", dueDate: "2026-12-24" }] },
    });
    const tasks = await createClaudeCodeDetector(run, NOW).detect(mails);

    expect(tasks).toEqual([{ mailId: "m03", title: "Payer la facture", description: "84,20 €.", dueDate: "2026-12-24" }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toContain('"mailId": "m03"');
    expect(calls[0].input).not.toContain("https://"); // links stay on our side
    expect(calls[0].args.join(" ")).toContain("Monday 2026-12-14");
  });

  it("does not call Claude when there is no email", async () => {
    const { run, calls } = fakeClaude({});
    expect(await createClaudeCodeDetector(run, NOW).detect([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("reports an unreadable answer or an expired sign-in (US-6.6)", async () => {
    const mails = await createMockMailReader(NOW).listRecent();
    await expect(createClaudeCodeDetector(fakeClaude({ is_error: false, structured_output: { tasks: "?" } }).run, NOW).detect(mails)).rejects.toThrow(
      InvalidAssistantReplyError,
    );
    const expired = fakeClaude({ is_error: true, result: "Failed to authenticate" });
    await expect(createClaudeCodeDetector(expired.run, NOW).detect(mails)).rejects.toMatchObject({ kind: "auth" } satisfies Partial<AssistantError>);
  });
});

describe("getMailTaskDetector (mock)", () => {
  it("proposes a task only for sample emails that need an action", async () => {
    const mails = buildSampleMails(NOW());
    const tasks = await getMailTaskDetector("2026-12-14", "fr", { LLM_PROVIDER: "mock" }).detect(mails);
    const needsAction = new Set(mails.filter((mail) => mail.needsAction).map((mail) => mail.id));
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((task) => needsAction.has(task.mailId))).toBe(true);
  });
});

describe("isMailScanAvailable", () => {
  it("shows the button online only with the Claude API and Gmail (US-7.6), never on the demo", () => {
    const online = { DATA_PROVIDER: "supabase", VERCEL: "1" };
    expect(isMailScanAvailable({ ...online, LLM_PROVIDER: "claude", MAIL_PROVIDER: "gmail" })).toBe(true);
    expect(isMailScanAvailable({ ...online, LLM_PROVIDER: "claude", MAIL_PROVIDER: "mock" })).toBe(false);
    expect(isMailScanAvailable({ ...online, LLM_PROVIDER: "claude" })).toBe(false);
    expect(isMailScanAvailable({ ...online, LLM_PROVIDER: "claude-code", MAIL_PROVIDER: "gmail" })).toBe(false); // D25
    expect(isMailScanAvailable({ ...online, LLM_PROVIDER: "mock", MAIL_PROVIDER: "gmail" })).toBe(false);
    expect(isMailScanAvailable({ VERCEL: "1", LLM_PROVIDER: "claude", MAIL_PROVIDER: "gmail" })).toBe(false); // demo
  });

  it("shows the button on the computer, with real tasks and an assistant", () => {
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "claude-code" })).toBe(true);
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "claude" })).toBe(true); // US-7.4
    expect(isMailScanAvailable({ DATA_PROVIDER: "file" })).toBe(true); // mock assistant by default
    expect(isMailScanAvailable({})).toBe(false); // demo
    expect(isMailScanAvailable({ DATA_PROVIDER: "supabase" })).toBe(false); // no assistant (D25)
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "mock", VERCEL: "1" })).toBe(false);
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "nope" })).toBe(false);
  });

  it("never lets the sample assistant read a real mailbox: it would mark real emails as analysed for nothing", () => {
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "mock", MAIL_PROVIDER: "gmail" })).toBe(false);
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", MAIL_PROVIDER: "gmail" })).toBe(false); // empty = mock
    expect(isMailScanAvailable({ DATA_PROVIDER: "supabase", LLM_PROVIDER: "mock", MAIL_PROVIDER: "gmail" })).toBe(false);
    expect(isMailScanAvailable({ DATA_PROVIDER: "file", LLM_PROVIDER: "mock", MAIL_PROVIDER: "mock" })).toBe(true);
  });
});
