import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateProposalFile } from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";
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
    expect(listed.map((p) => p.id)).toEqual(["p4", "p3", "p2", "p1"]);

    await repository.remove("p2");
    const saved = JSON.parse(await readFile(path, "utf-8"));
    expect(saved.proposals.map((p: { id: string }) => p.id)).not.toContain("p2");
    await expect(repository.remove("p2")).rejects.toBeInstanceOf(TaskSourceError);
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
    expect(await repository.list()).toHaveLength(4);

    await repository.remove("p1");
    await repository.remove("p3");
    expect(jar.value).toBe("p1,p3");
    expect((await repository.list()).map((p) => p.id)).toEqual(["p4", "p2"]);
    await expect(repository.remove("p1")).rejects.toBeInstanceOf(TaskSourceError);
  });

  it("ignores a damaged or edited cookie", () => {
    expect(decodeHandledIds("p1,<script>")).toEqual(new Set());
    expect(decodeHandledIds(undefined)).toEqual(new Set());
    expect(encodeHandledIds(decodeHandledIds("p1,p2"))).toBe("p1,p2");
  });
});
