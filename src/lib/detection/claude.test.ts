import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AssistantError, InvalidAssistantReplyError } from "@/core/assistant";
import { createMemoryUsageCounter } from "@/core/assistant-limit";
import type { ClaudeCaller, ClaudeRequest } from "@/lib/assistant/claude";
import { createMockMailReader } from "@/lib/mail/mock";
import { buildDetectionRequest, createClaudeDetector } from "./claude";

// Monday 14 December 2026, 10:00 in Paris.
const NOW = () => new Date("2026-12-14T09:00:00Z");

/** An answer of the API, as the SDK returns it. Only the fields the detector reads matter. */
function answer(body: unknown, stop_reason = "end_turn"): Anthropic.Beta.BetaMessage {
  return {
    content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
    stop_reason,
    usage: { input_tokens: 3000, output_tokens: 400 },
  } as unknown as Anthropic.Beta.BetaMessage;
}

/** A fake API: the real (paid) one is never called by the tests. */
function fakeApi(reply: Anthropic.Beta.BetaMessage | Error) {
  const requests: ClaudeRequest[] = [];
  const call: ClaudeCaller = async (request) => {
    requests.push(request);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { call, requests };
}

function detector(call: ClaudeCaller, max = 30) {
  const counter = createMemoryUsageCounter(() => "2026-12-14");
  return createClaudeDetector({ counter, max, call, now: NOW, model: "claude-haiku-5-5" });
}

const TASK = { mailId: "m03", title: "Payer la facture", description: "84,20 €.", dueDate: "2026-12-24" };

describe("createClaudeDetector (US-7.4)", () => {
  it("sends all the emails in one call and keeps the checked tasks", async () => {
    const mails = await createMockMailReader(NOW).listRecent();
    const api = fakeApi(answer({ tasks: [TASK, { ...TASK, mailId: "unknown" }] }));
    const tasks = await detector(api.call).detect(mails);

    expect(tasks).toEqual([TASK]); // a task about an email that was not sent is dropped
    expect(api.requests).toHaveLength(1);
    const content = api.requests[0].messages[0].content as string;
    expect(content).toContain('"mailId": "m03"');
    expect(content).not.toContain("https://"); // links stay on our side
    expect(api.requests[0].system).toContain("Monday 2026-12-14");
  });

  it("does not call the API, nor count, when there is no email", async () => {
    const api = fakeApi(answer({ tasks: [] }));
    const counter = createMemoryUsageCounter(() => "2026-12-14");
    const scan = createClaudeDetector({ counter, max: 1, call: api.call, now: NOW });
    expect(await scan.detect([])).toEqual([]);
    expect(api.requests).toHaveLength(0);
    expect(await counter.take(1)).toBe(true); // the only call of the day is still free
  });

  it("stops at the daily cap without calling the API", async () => {
    const mails = await createMockMailReader(NOW).listRecent();
    const api = fakeApi(answer({ tasks: [] }));
    const scan = detector(api.call, 1);
    await scan.detect(mails);
    await expect(scan.detect(mails)).rejects.toMatchObject({ kind: "limit" });
    expect(api.requests).toHaveLength(1);
  });

  it("says when the key is refused, and when the answer is unusable", async () => {
    const mails = await createMockMailReader(NOW).listRecent();
    const refused = new Anthropic.AuthenticationError(401, undefined, "invalid x-api-key", new Headers());
    await expect(detector(fakeApi(refused).call).detect(mails)).rejects.toBeInstanceOf(AssistantError);
    await expect(detector(fakeApi(answer("pas du JSON")).call).detect(mails)).rejects.toBeInstanceOf(InvalidAssistantReplyError);
    await expect(detector(fakeApi(answer({ tasks: [] }, "refusal")).call).detect(mails)).rejects.toBeInstanceOf(
      InvalidAssistantReplyError,
    );
  });
});

describe("buildDetectionRequest", () => {
  it("imposes the task list shape and adds fallbacks only for the larger models", () => {
    const haiku = buildDetectionRequest("claude-haiku-5-5", "2026-12-14", "Emails: []");
    expect(haiku.output_config?.format).toMatchObject({ type: "json_schema" });
    expect(haiku).not.toHaveProperty("fallbacks");
    expect(buildDetectionRequest("claude-opus-5-5", "2026-12-14", "Emails: []")).toHaveProperty("fallbacks", "default");
  });
});
