import { addDays, nextWeekday } from "@/core/due-groups";
import { buildProposalsFromMails, type DetectedTask } from "@/core/mail-detection";
import type { Mail } from "@/core/mail";
import type { TaskProposal } from "@/core/proposal";
import type { Locale } from "@/i18n/routing";
import { buildSampleMails } from "./mails";

/** The words of a sample task, written once per interface language. */
type SampleText = Record<Locale, Pick<TaskProposal, "title" | "description">>;

/** What the sample detector "finds" in one sample email: its words, and how its due date follows from today. */
interface SampleTask {
  mailId: string;
  text: SampleText;
  due: (today: string) => string;
}

const inDays = (days: number) => (today: string) => addDays(today, days);
/** For an email that names a weekday: the date always falls on that day, whenever the demo is opened (US-19.5). */
const WEDNESDAY = 3;
const THURSDAY = 4;
const next = (weekday: number) => (today: string) => nextWeekday(today, weekday);

// Made-up proposals only, each one built from a sample email flagged needsAction (src/mocks/mails.ts):
// what a good assistant would suggest (US-7.2). The demo is public: nothing here may reveal anything about Thomas.
const SAMPLE_TASKS: SampleTask[] = [
  {
    mailId: "m01",
    text: {
      en: { title: "Confirm the dentist appointment", description: "Click the link in the email to confirm Thursday 10 am, before Wednesday noon." },
      fr: { title: "Confirmer le rendez-vous chez le dentiste", description: "Cliquer sur le lien du mail pour confirmer jeudi 10 h, avant mercredi midi." },
    },
    due: next(WEDNESDAY), // "avant mercredi midi"
  },
  {
    mailId: "m03",
    text: {
      en: { title: "Pay the November energy bill", description: "€84.20 to pay from the customer account." },
      fr: { title: "Payer la facture d'énergie de novembre", description: "84,20 € à régler depuis l'espace client." },
    },
    due: inDays(10),
  },
  {
    mailId: "m04",
    text: {
      en: { title: "Answer Claire about Saturday's dinner", description: "Say whether I'm coming and whether I bring a dessert." },
      fr: { title: "Répondre à Claire pour le dîner de samedi", description: "Dire si je viens et si j'apporte un dessert." },
    },
    due: next(THURSDAY), // "d'ici jeudi"
  },
  {
    mailId: "m06",
    text: {
      en: { title: "Return the museum trip permission slip", description: "Sign the form and give it back to school with €6." },
      fr: { title: "Rendre l'autorisation de sortie au musée", description: "Signer le formulaire et le rendre à l'école avec 6 €." },
    },
    due: next(THURSDAY), // "avant vendredi"
  },
  {
    mailId: "m08",
    text: {
      en: { title: "Send the repair invoice to the insurer", description: "Upload a photo of the repair invoice for the water damage claim." },
      fr: { title: "Envoyer la facture de réparation à l'assurance", description: "Déposer en ligne une photo de la facture pour le dossier dégât des eaux." },
    },
    // The email gives no deadline: the user picks one before accepting.
    due: () => "",
  },
];

/**
 * The sample detector's answer (DATA_PROVIDER=mock, LLM_PROVIDER=mock): a fixed task for each sample email it knows,
 * nothing for any other email. No AI: the demo stays free and always gives the same inbox.
 */
export function detectSampleTasks(mails: Mail[], today: string, locale: Locale): DetectedTask[] {
  const ids = new Set(mails.map((mail) => mail.id));
  return SAMPLE_TASKS.filter(({ mailId }) => ids.has(mailId)).map(({ mailId, text, due }) => ({
    mailId,
    ...text[locale],
    dueDate: due(today),
  }));
}

/**
 * The sample inbox (online demo, and `npm run proposals:seed`): the sample detector run on the sample emails,
 * dated around today, written in the visitor's language. The emails stay in French: a French mailbox.
 */
export function buildSampleProposals(today: string, locale: Locale, now: Date): TaskProposal[] {
  const mails = buildSampleMails(now);
  return buildProposalsFromMails(mails, detectSampleTasks(mails, today, locale), now);
}
