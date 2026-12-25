import { describe, expect, it } from "vitest";
import { InvalidAssistantReplyError } from "./assistant";
import type { Mail } from "./mail";
import { buildProposalsFromMails, parseDetectedTasks, proposalIdForMail, selectUnscannedMails } from "./mail-detection";
import { validateProposalFile } from "./proposal";

const NOW = new Date("2026-12-14T09:00:00.000Z");

function mail(id: string): Mail {
  return {
    id,
    from: "Énergie Plus <factures@energie-plus.example.com>",
    subject: "Votre facture est disponible",
    receivedAt: "2026-12-14T08:00:00.000Z",
    snippet: "Montant : 84,20 €. Code client secret 123456.",
    url: `https://mail.example.com/messages/${id}`,
  };
}

describe("parseDetectedTasks", () => {
  const mails = [mail("m1"), mail("m2")];

  it("keeps one checked task per known email", () => {
    const tasks = parseDetectedTasks(
      {
        tasks: [
          { mailId: "m1", title: "  Payer la facture  ", description: "84,20 €.", dueDate: "2026-12-24" },
          { mailId: "m1", title: "Doublon", description: "Deuxième tâche pour le même mail.", dueDate: "" },
          { mailId: "inconnu", title: "Inventé", description: "Mail qui n'existe pas.", dueDate: "" },
          { mailId: "m2", title: "Répondre", description: "Sans date.", dueDate: "vendredi" },
          { mailId: "m2", title: "", description: "" },
        ],
      },
      mails,
    );
    expect(tasks).toEqual([
      { mailId: "m1", title: "Payer la facture", description: "84,20 €.", dueDate: "2026-12-24" },
      { mailId: "m2", title: "Répondre", description: "Sans date.", dueDate: "" },
    ]);
  });

  it("keeps a task without description, not one without title (US-19.6)", () => {
    const raw = { tasks: [{ mailId: "m1", title: "Payer la facture", description: "" }, { mailId: "m2", title: "", description: "Détail" }] };
    expect(parseDetectedTasks(raw, mails)).toEqual([{ mailId: "m1", title: "Payer la facture", description: "", dueDate: "" }]);
  });

  it("cuts a text that is too long instead of saving it", () => {
    const [task] = parseDetectedTasks({ tasks: [{ mailId: "m1", title: "x".repeat(500), description: "y".repeat(5000) }] }, mails);
    expect(task.title).toHaveLength(200);
    expect(task.description).toHaveLength(2000);
  });

  it("refuses an answer that is not a list of tasks", () => {
    expect(() => parseDetectedTasks({ title: "x" }, mails)).toThrow(InvalidAssistantReplyError);
    expect(() => parseDetectedTasks(null, mails)).toThrow(InvalidAssistantReplyError);
  });

  it("skips an item whose fields are not text", () => {
    expect(parseDetectedTasks({ tasks: [{ mailId: "m1", title: 42, description: "x" }, "texte"] }, mails)).toEqual([]);
  });
});

describe("buildProposalsFromMails", () => {
  it("builds valid proposals with a link to the email, and never its content", () => {
    const proposals = buildProposalsFromMails(
      [mail("m1")],
      [{ mailId: "m1", title: "Payer la facture", description: "84,20 € à régler.", dueDate: "" }],
      NOW,
    );
    expect(proposals).toEqual([
      {
        id: "mail-m1",
        title: "Payer la facture",
        description: "84,20 € à régler.",
        dueDate: "",
        origin: {
          from: mail("m1").from,
          subject: mail("m1").subject,
          url: mail("m1").url,
          receivedAt: mail("m1").receivedAt,
        },
        proposedAt: NOW.toISOString(),
      },
    ]);
    expect(JSON.stringify(proposals)).not.toContain("secret");
    expect(validateProposalFile({ schemaVersion: 1, proposals }).ok).toBe(true);
  });
});

describe("proposalIdForMail", () => {
  it("gives an id the demo cookie accepts", () => {
    expect(proposalIdForMail("18c2f0a9b1d3e4f5")).toBe("mail-18c2f0a9b1d3e4f5");
    expect(proposalIdForMail("a/b c,d")).toMatch(/^[\w-]{1,40}$/);
    expect(proposalIdForMail("x".repeat(100))).toMatch(/^[\w-]{1,40}$/);
  });
});

describe("selectUnscannedMails (US-7.3)", () => {
  it("keeps only the emails never analysed, in the same order", () => {
    const mails = [mail("a"), mail("b"), mail("c")];
    expect(selectUnscannedMails(mails, ["b"]).map((m) => m.id)).toEqual(["a", "c"]);
    expect(selectUnscannedMails(mails, [])).toEqual(mails);
    expect(selectUnscannedMails(mails, ["a", "b", "c"])).toEqual([]);
  });
});
