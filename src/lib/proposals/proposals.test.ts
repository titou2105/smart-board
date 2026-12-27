import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateProposalFile } from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";
import { addDays } from "@/core/due-groups";
import { buildSampleProposals } from "@/mocks/proposals";
import { buildSampleMails } from "@/mocks/mails";
import { createDemoProposalRepository, decodeHandledIds, encodeHandledIds } from "./demo-repository";
import { createFileProposalRepository, saveProposalFile } from "./file-repository";

const NOW = new Date("2026-12-14T09:00:00.000Z");
const samples = (locale: "en" | "fr" = "fr") => buildSampleProposals("2026-12-14", locale, NOW);

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "smart-board-proposals-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("buildSampleProposals", () => {
  it("builds valid proposals from emails that need an action, in both languages", () => {
    const needsAction = new Set(buildSampleMails(NOW).filter((mail) => mail.needsAction).map((mail) => mail.url));
    for (const locale of ["en", "fr"] as const) {
      const proposals = samples(locale);
      expect(validateProposalFile({ schemaVersion: 1, proposals }).ok).toBe(true);
      expect(proposals.every((proposal) => needsAction.has(proposal.origin.url))).toBe(true);
    }
    expect(samples("en")[0].title).not.toBe(samples("fr")[0].title);
    // The insurance email gives no deadline: its proposal has none either.
    expect(samples().find((proposal) => proposal.id === "mail-m08")?.dueDate).toBe("");
  });
});

describe("sample due dates (US-19.5)", () => {
  // Monday 14 to Sunday 20 December 2026: whatever the day of the visit, the date matches the weekday in the email.
  it.each([14, 15, 16, 17, 18, 19, 20])("match the emails on December %i", (day) => {
    const today = `2026-12-${day}`;
    const proposals = buildSampleProposals(today, "fr", NOW);
    const due = (id: string) => proposals.find((proposal) => proposal.id === id)!.dueDate;
    const weekday = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();
    expect(weekday(due("mail-m01"))).toBe(3); // the dentist: "avant mercredi midi"
    expect(weekday(due("mail-m04"))).toBe(4); // Claire: "d'ici jeudi"
    expect(weekday(due("mail-m06"))).toBe(4); // the school: "avant vendredi"
    for (const id of ["mail-m01", "mail-m04", "mail-m06"]) {
      expect(due(id) > today && due(id) <= addDays(today, 7)).toBe(true);
    }
  });
});

describe("createFileProposalRepository", () => {
  it("has nothing to validate when the file does not exist", async () => {
    expect(await createFileProposalRepository(join(dir, "missing.json")).list()).toEqual([]);
  });

  it("lists the oldest email first and removes a proposal for good", async () => {
    const path = join(dir, "proposals.json");
    await saveProposalFile(path, { schemaVersion: 1, proposals: samples() });
    const repository = createFileProposalRepository(path);
    const listed = await repository.list();
    expect(listed.map((p) => p.id)).toEqual(["mail-m08", "mail-m06", "mail-m04", "mail-m03", "mail-m01"]);

    await repository.remove("mail-m03");
    const saved = JSON.parse(await readFile(path, "utf-8"));
    expect(saved.proposals.map((p: { id: string }) => p.id)).not.toContain("mail-m03");
    await expect(repository.remove("mail-m03")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("puts a rejected proposal back, exactly as it was (US-19.2)", async () => {
    const repository = createFileProposalRepository(join(dir, "restored.json"));
    await repository.add(samples());
    const before = await repository.list();
    await repository.remove("mail-m03");
    await repository.restore("mail-m03");
    expect(await repository.list()).toEqual(before);
    await expect(repository.restore("mail-m03")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("adds new proposals once, and refuses to write a broken one (US-7.2)", async () => {
    const path = join(dir, "added.json");
    const repository = createFileProposalRepository(path);
    expect(await repository.add(samples())).toBe(5);
    expect(await repository.add(samples())).toBe(0); // scanning twice adds nothing
    expect(await repository.list()).toHaveLength(5);

    // An accepted or rejected proposal does not come back at the next scan.
    await repository.remove("mail-m01");
    expect(await repository.add(samples())).toBe(0);
    expect(await repository.list()).toHaveLength(4);

    const broken = { ...samples()[0], id: "mail-x", title: "x".repeat(201) };
    await expect(repository.add([broken])).rejects.toBeInstanceOf(TaskSourceError);
    expect(await repository.list()).toHaveLength(4);
  });

  it("remembers the emails already analysed, with or without a proposal (US-7.3)", async () => {
    const repository = createFileProposalRepository(join(dir, "scanned.json"));
    expect(await repository.scannedMailIds()).toEqual([]);
    // Only emails with nothing to do: no proposal, but the file still remembers them.
    expect(await repository.add([], ["m02", "m05"])).toBe(0);
    expect(await repository.scannedMailIds()).toEqual(["m02", "m05"]);
    expect(await repository.add(samples().slice(0, 1), ["m01"])).toBe(1);
    expect(await repository.scannedMailIds()).toEqual(["m02", "m05", "m01"]);
  });

  it("explains why a file is invalid", async () => {
    const path = join(dir, "invalid.json");
    await writeFile(path, JSON.stringify({ schemaVersion: 1, proposals: [{ id: "p1" }] }));
    const error = await createFileProposalRepository(path).list().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaskSourceError);
    expect((error as TaskSourceError).details.length).toBeGreaterThan(0);
  });
});

describe("createDemoProposalRepository", () => {
  function fakeJar(initial?: string) {
    const jar = {
      value: initial,
      async read() {
        return jar.value;
      },
      async write(value: string) {
        jar.value = value;
      },
    };
    return jar;
  }

  it("hides the proposals the visitor has handled, and remembers them in the cookie", async () => {
    const jar = fakeJar();
    const repository = createDemoProposalRepository(jar, async () => samples());
    expect(await repository.list()).toHaveLength(5);

    await repository.remove("mail-m01");
    await repository.remove("mail-m04");
    expect(jar.value).toBe("mail-m01,mail-m04");
    expect((await repository.list()).map((p) => p.id)).toEqual(["mail-m08", "mail-m06", "mail-m03"]);
    await expect(repository.remove("mail-m01")).rejects.toBeInstanceOf(TaskSourceError);
    await expect(repository.add(samples())).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("puts a rejected proposal back (US-19.2)", async () => {
    const jar = fakeJar("mail-m01,mail-m04");
    const repository = createDemoProposalRepository(jar, async () => samples());
    await repository.restore("mail-m01");
    expect(jar.value).toBe("mail-m04");
    expect((await repository.list()).map((p) => p.id)).toContain("mail-m01");
    await expect(repository.restore("mail-m01")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("ignores a damaged or edited cookie", () => {
    expect(decodeHandledIds("p1,<script>")).toEqual(new Set());
    expect(decodeHandledIds(undefined)).toEqual(new Set());
    expect(encodeHandledIds(decodeHandledIds("p1,p2"))).toBe("p1,p2");
  });
});
