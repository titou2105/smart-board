import { describe, expect, it } from "vitest";
import {
  MAX_HANDLED_IDS,
  MAX_RECENTLY_HANDLED,
  addProposals,
  emptyProposalFile,
  proposalToTask,
  removeProposal,
  restoreProposal,
  senderName,
  sortProposals,
  validateProposalFile,
  type TaskProposal,
} from "./proposal";

function proposal(overrides: Partial<TaskProposal> = {}): TaskProposal {
  return {
    id: "p1",
    title: "Confirmer le rendez-vous chez le dentiste",
    description: "Cliquer sur le lien du mail avant mercredi midi.",
    dueDate: "2026-12-16",
    origin: {
      from: "Cabinet dentaire <rdv@dentiste.example.com>",
      subject: "Confirmez votre rendez-vous",
      url: "https://mail.example.com/messages/m01",
      receivedAt: "2026-12-14T08:00:00.000Z",
    },
    proposedAt: "2026-12-14T09:00:00.000Z",
    ...overrides,
  };
}

describe("restoreProposal (US-19.2)", () => {
  const file = { schemaVersion: 1, proposals: [proposal(), proposal({ id: "p2" })] };

  it("brings a removed proposal back as it was, and a later scan does not duplicate it", () => {
    const removed = removeProposal(file, "p1");
    if (!removed.ok) throw new Error("not removed");
    expect(validateProposalFile(removed.file).ok).toBe(true);
    const restored = restoreProposal(removed.file, "p1");
    if (!restored.ok) throw new Error("not restored");
    expect(restored.file.proposals).toContainEqual(proposal());
    expect(restored.file.handledIds).toEqual([]);
    expect(restored.file.recentlyHandled).toEqual([]);
    expect(addProposals(restored.file, [proposal()]).added).toBe(0);
    expect(removeProposal(restored.file, "p1").ok).toBe(true);
  });

  it("refuses a proposal that was not removed", () => {
    expect(restoreProposal(file, "p1").ok).toBe(false);
  });

  it("only keeps the most recent ones", () => {
    let current: Parameters<typeof removeProposal>[0] = {
      schemaVersion: 1,
      proposals: Array.from({ length: MAX_RECENTLY_HANDLED + 1 }, (_, i) => proposal({ id: `q${i}` })),
    };
    for (const { id } of current.proposals) {
      const result = removeProposal(current, id);
      if (result.ok) current = result.file;
    }
    expect(current.recentlyHandled).toHaveLength(MAX_RECENTLY_HANDLED);
    expect(restoreProposal(current, "q0").ok).toBe(false);
  });

  it("refuses a file whose handled proposals are broken", () => {
    const broken = { ...proposal(), origin: { ...proposal().origin, url: "javascript:alert(1)" } };
    expect(validateProposalFile({ schemaVersion: 1, proposals: [], recentlyHandled: [broken] }).ok).toBe(false);
    expect(validateProposalFile({ schemaVersion: 1, proposals: [], recentlyHandled: "p1" }).ok).toBe(false);
  });
});

describe("validateProposalFile", () => {
  it("accepts a valid file", () => {
    const result = validateProposalFile({ schemaVersion: 1, proposals: [proposal()] });
    expect(result.ok).toBe(true);
  });

  it("lists every problem of a broken proposal", () => {
    const broken = { ...proposal(), title: " ", dueDate: "mercredi", origin: { ...proposal().origin, url: "javascript:alert(1)" } };
    const result = validateProposalFile({ schemaVersion: 1, proposals: [broken] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(3);
      expect(result.errors.join(" ")).toContain("origin.url");
    }
  });

  it("accepts a proposal without due date, but not a title that is too long (US-7.2)", () => {
    expect(validateProposalFile({ schemaVersion: 1, proposals: [proposal({ dueDate: "" })] }).ok).toBe(true);
    expect(validateProposalFile({ schemaVersion: 1, proposals: [proposal({ title: "x".repeat(201) })] }).ok).toBe(false);
  });

  it("accepts an empty description, but not an absent or too long one (US-19.6)", () => {
    expect(validateProposalFile({ schemaVersion: 1, proposals: [proposal({ description: "" })] }).ok).toBe(true);
    expect(validateProposalFile({ schemaVersion: 1, proposals: [{ ...proposal(), description: undefined }] }).ok).toBe(false);
    expect(validateProposalFile({ schemaVersion: 1, proposals: [proposal({ description: "x".repeat(2001) })] }).ok).toBe(false);
  });

  it("refuses duplicate ids and a wrong version", () => {
    expect(validateProposalFile({ schemaVersion: 1, proposals: [proposal(), proposal()] }).ok).toBe(false);
    expect(validateProposalFile({ schemaVersion: 2, proposals: [] }).ok).toBe(false);
    expect(validateProposalFile([]).ok).toBe(false);
  });
});

describe("removeProposal", () => {
  it("removes one proposal without touching the original file", () => {
    const file = { ...emptyProposalFile(), proposals: [proposal(), proposal({ id: "p2" })] };
    const result = removeProposal(file, "p1");
    expect(result.ok && result.file.proposals.map((p) => p.id)).toEqual(["p2"]);
    expect(result.ok && result.file.handledIds).toEqual(["p1"]);
    expect(file.proposals).toHaveLength(2);
  });

  it("refuses handledIds that are not a list of texts", () => {
    expect(validateProposalFile({ schemaVersion: 1, proposals: [], handledIds: [1] }).ok).toBe(false);
    expect(validateProposalFile({ schemaVersion: 1, proposals: [], handledIds: ["p1"] }).ok).toBe(true);
  });

  it("refuses an unknown id", () => {
    expect(removeProposal(emptyProposalFile(), "nope").ok).toBe(false);
  });
});

describe("proposalToTask", () => {
  it("keeps the proposal as is, with the source mail", () => {
    expect(proposalToTask(proposal())).toEqual({
      title: "Confirmer le rendez-vous chez le dentiste",
      description: "Cliquer sur le lien du mail avant mercredi midi.",
      dueDate: "2026-12-16",
      source: "mail",
    });
  });

  it("applies the user's edits", () => {
    const task = proposalToTask(proposal(), { title: "  Appeler le dentiste ", dueDate: "2026-12-17" });
    expect(task).toMatchObject({ title: "Appeler le dentiste", dueDate: "2026-12-17", source: "mail" });
  });

  it("saves the category the user picked (US-19.3)", () => {
    expect(proposalToTask(proposal(), { category: "pro" })).toMatchObject({ category: "pro", source: "mail" });
  });

  it("accepts a proposal without description, or whose description was emptied (US-19.6)", () => {
    expect(proposalToTask(proposal({ description: "" }))).toMatchObject({ description: "", source: "mail" });
    expect(proposalToTask(proposal(), { description: " " })).toMatchObject({ description: "" });
  });

  it("returns null when an edit leaves a required field empty or invalid", () => {
    expect(proposalToTask(proposal(), { title: "" })).toBeNull();
    expect(proposalToTask(proposal(), { dueDate: "2026-02-30" })).toBeNull();
  });
});

describe("sortProposals and senderName", () => {
  it("puts the oldest email first", () => {
    const recent = proposal({ id: "p2", origin: { ...proposal().origin, receivedAt: "2026-12-14T10:00:00.000Z" } });
    const old = proposal({ id: "p3", origin: { ...proposal().origin, receivedAt: "2026-12-10T10:00:00.000Z" } });
    expect(sortProposals([recent, old]).map((p) => p.id)).toEqual(["p3", "p2"]);
  });

  it("keeps only the sender's name", () => {
    expect(senderName("Cabinet dentaire <rdv@dentiste.example.com>")).toBe("Cabinet dentaire");
    expect(senderName('"Marc Dubois" <marc@example.org>')).toBe("Marc Dubois");
    expect(senderName("marc@example.org")).toBe("marc@example.org");
  });
});

describe("addProposals with scanned emails (US-7.3)", () => {
  it("remembers the analysed emails, even those that gave no proposal", () => {
    const first = addProposals(emptyProposalFile(), [proposal()], ["m01", "m02"]);
    expect(first).toMatchObject({ added: 1, changed: true });
    expect(first.file.scannedMailIds).toEqual(["m01", "m02"]);

    // Same scan again: nothing new to save.
    const second = addProposals(first.file, [proposal()], ["m02", "m01"]);
    expect(second).toMatchObject({ added: 0, changed: false });

    // A new email with nothing to do: no proposal, but it is remembered.
    const third = addProposals(second.file, [], ["m03"]);
    expect(third).toMatchObject({ added: 0, changed: true });
    expect(third.file.scannedMailIds).toEqual(["m01", "m02", "m03"]);
    expect(validateProposalFile(third.file).ok).toBe(true);
  });

  it("keeps only the most recent scanned ids", () => {
    const ids = Array.from({ length: MAX_HANDLED_IDS + 10 }, (_, i) => `m${i}`);
    const { file } = addProposals(emptyProposalFile(), [], ids);
    expect(file.scannedMailIds).toHaveLength(MAX_HANDLED_IDS);
    expect(file.scannedMailIds?.[0]).toBe("m10");
  });

  it("refuses scannedMailIds that are not a list of texts", () => {
    expect(validateProposalFile({ schemaVersion: 1, proposals: [], scannedMailIds: [1] }).ok).toBe(false);
  });
});
