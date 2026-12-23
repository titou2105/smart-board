import { describe, expect, it } from "vitest";
import { buildSampleMails } from "@/mocks/mails";
import { getMailReader } from "./index";
import { createMockMailReader } from "./mock";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const reader = createMockMailReader(() => NOW);

describe("mock MailReader", () => {
  it("lists about twenty emails, newest first", async () => {
    const mails = await reader.listRecent();
    expect(mails.length).toBeGreaterThanOrEqual(18);
    expect(mails.length).toBeLessThanOrEqual(22);
    const dates = mails.map((mail) => mail.receivedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("fills every field, with past dates and a link to the original", async () => {
    for (const mail of await reader.listRecent()) {
      expect(mail.id).not.toBe("");
      expect(mail.from).not.toBe("");
      expect(mail.subject).not.toBe("");
      expect(mail.snippet).not.toBe("");
      expect(Date.parse(mail.receivedAt)).toBeLessThan(NOW.getTime());
      expect(mail.url).toMatch(/^https:\/\//);
    }
  });

  it("gives each email its own id", async () => {
    const ids = (await reader.listRecent()).map((mail) => mail.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("respects the limit", async () => {
    expect(await reader.listRecent(5)).toHaveLength(5);
    expect(await reader.listRecent(0)).toEqual([]);
  });

  it("leaves out the opened emails when only the unread ones are asked for (US-7.7)", async () => {
    const all = (await reader.listRecent()).map((mail) => mail.id);
    const unread = (await reader.listRecent(undefined, { unreadOnly: true })).map((mail) => mail.id);
    expect(all.filter((id) => !unread.includes(id))).toEqual(["m01", "m02"]);
  });

  it("only returns the fields of the interface", async () => {
    const [mail] = await reader.listRecent(1);
    expect(Object.keys(mail).sort()).toEqual(["from", "id", "receivedAt", "snippet", "subject", "url"]);
  });

  it("mixes emails that need an action and emails that do not", () => {
    const samples = buildSampleMails(NOW);
    const needAction = samples.filter((mail) => mail.needsAction).length;
    expect(needAction).toBeGreaterThanOrEqual(5);
    expect(samples.length - needAction).toBeGreaterThanOrEqual(5);
  });

  it("only uses example domains, so the public demo reveals nothing real", () => {
    for (const mail of buildSampleMails(NOW)) {
      expect(mail.from).toMatch(/@[\w.-]*example\.(com|org)>?$/);
    }
  });
});

describe("getMailReader", () => {
  it("uses the sample emails by default", async () => {
    expect(await getMailReader({}).listRecent(1)).toHaveLength(1);
  });

  it("always uses the sample emails in the demo, whatever MAIL_PROVIDER says", async () => {
    const demo = getMailReader({ DATA_PROVIDER: "mock", MAIL_PROVIDER: "gmail" });
    expect(await demo.listRecent(1)).toHaveLength(1);
  });

  it("says clearly that Yahoo is not plugged in yet", () => {
    expect(() => getMailReader({ DATA_PROVIDER: "file", MAIL_PROVIDER: "yahoo" })).toThrow(/US-8\.4/);
  });

  it("refuses an unknown provider", () => {
    expect(() => getMailReader({ DATA_PROVIDER: "file", MAIL_PROVIDER: "outlook" })).toThrow(/inconnu/);
  });
});
