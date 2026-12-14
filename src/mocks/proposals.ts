import { addDays } from "@/core/due-groups";
import type { TaskProposal } from "@/core/proposal";
import type { Locale } from "@/i18n/routing";
import { buildSampleMails } from "./mails";

/** The words of a sample proposal, written once per interface language. */
type SampleText = Record<Locale, Pick<TaskProposal, "title" | "description">>;

/** One sample proposal: the sample email it comes from, and a due date in "days from today". */
interface SampleProposal {
  id: string;
  mailId: string;
  text: SampleText;
  dueInDays: number;
}

// Made-up proposals only, each one built from a sample email flagged needsAction (src/mocks/mails.ts):
// what a good assistant would suggest (US-7.2). The demo is public: nothing here may reveal anything about Thomas.
const SAMPLE_PROPOSALS: SampleProposal[] = [
  {
    id: "p1",
    mailId: "m01",
    text: {
      en: { title: "Confirm the dentist appointment", description: "Click the link in the email to confirm Thursday 10 am, before Wednesday noon." },
      fr: { title: "Confirmer le rendez-vous chez le dentiste", description: "Cliquer sur le lien du mail pour confirmer jeudi 10 h, avant mercredi midi." },
    },
    dueInDays: 2,
  },
  {
    id: "p2",
    mailId: "m03",
    text: {
      en: { title: "Pay the November energy bill", description: "€84.20 to pay from the customer account." },
      fr: { title: "Payer la facture d'énergie de novembre", description: "84,20 € à régler depuis l'espace client." },
    },
    dueInDays: 10,
  },
  {
    id: "p3",
    mailId: "m04",
    text: {
      en: { title: "Answer Claire about Saturday's dinner", description: "Say whether I'm coming and whether I bring a dessert." },
      fr: { title: "Répondre à Claire pour le dîner de samedi", description: "Dire si je viens et si j'apporte un dessert." },
    },
    dueInDays: 3,
  },
  {
    id: "p4",
    mailId: "m06",
    text: {
      en: { title: "Return the museum trip permission slip", description: "Sign the form and give it back to school with €6." },
      fr: { title: "Rendre l'autorisation de sortie au musée", description: "Signer le formulaire et le rendre à l'école avec 6 €." },
    },
    dueInDays: 4,
  },
];

/**
 * The sample inbox (DATA_PROVIDER=mock, and `npm run proposals:seed`): dated around today, written in the
 * visitor's language. The emails stay in French: they are what a French mailbox would contain.
 */
export function buildSampleProposals(today: string, locale: Locale, now: Date): TaskProposal[] {
  const mails = new Map(buildSampleMails(now).map((mail) => [mail.id, mail]));
  return SAMPLE_PROPOSALS.map(({ id, mailId, text, dueInDays }) => {
    const mail = mails.get(mailId);
    if (!mail) throw new Error(`Mail fictif introuvable : ${mailId}`);
    return {
      id,
      ...text[locale],
      dueDate: addDays(today, dueInDays),
      origin: { from: mail.from, subject: mail.subject, url: mail.url, receivedAt: mail.receivedAt },
      proposedAt: now.toISOString(),
    };
  });
}
