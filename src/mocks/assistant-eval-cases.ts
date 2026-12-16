import type { EvalSet } from "@/core/assistant-eval";

/**
 * 20 sentences with the card expected from the assistant (US-6.4), read on a fixed day.
 * Wednesday 16 December 2026: "demain" = 17, "vendredi" = 18, "lundi prochain" = 21.
 * To add a case: a realistic sentence, the keywords a good title must hold, the details (or null), the date (or null).
 */
export const ASSISTANT_EVAL_SET: EvalSet = {
  today: "2026-12-16",
  cases: [
    {
      sentence: "Appeler le plombier avant vendredi pour la fuite sous l'évier",
      expected: { title: ["plombier"], description: ["fuite"], dueDate: "2026-12-18" },
    },
    {
      sentence: "Renouveler mon passeport",
      expected: { title: ["passeport"], description: null, dueDate: null },
    },
    {
      sentence: "Payer la facture d'électricité demain",
      expected: { title: ["facture"], description: null, dueDate: "2026-12-17" },
    },
    {
      sentence: "Prendre rendez-vous chez le dentiste lundi prochain, j'ai mal à une dent du fond",
      expected: { title: ["dentiste"], description: ["dent du fond|mal"], dueDate: "2026-12-21" },
    },
    {
      sentence: "Acheter un cadeau pour l'anniversaire de Léa le 20 décembre",
      expected: { title: ["cadeau"], description: ["anniversaire|lea"], dueDate: "2026-12-20" },
    },
    {
      sentence: "Réserver l'hôtel à Lyon pour le séminaire, au plus tard le 8 janvier",
      expected: { title: ["hotel"], description: ["seminaire|lyon"], dueDate: "2027-01-08" },
    },
    {
      sentence: "Rappeler maman",
      expected: { title: ["maman"], description: null, dueDate: null },
    },
    {
      sentence: "Faire la déclaration de revenus avant la fin du mois",
      expected: { title: ["declaration"], description: null, dueDate: "2026-12-31" },
    },
    {
      sentence: "Répondre au mail de Marc sur le budget 2027 d'ici vendredi",
      expected: { title: ["marc|mail"], description: ["budget"], dueDate: "2026-12-18" },
    },
    {
      sentence: "Résilier l'abonnement à la salle de sport, le préavis est d'un mois",
      expected: { title: ["resili", "abonnement|sport"], description: ["preavis"], dueDate: null },
    },
    {
      sentence: "Inscrire les enfants au centre aéré avant le 15 janvier",
      expected: { title: ["inscri"], description: null, dueDate: "2027-01-15" },
    },
    {
      sentence: "Changer les pneus de la voiture dans deux semaines",
      expected: { title: ["pneu"], description: null, dueDate: "2026-12-30" },
    },
    {
      sentence: "Préparer la présentation du comité de pilotage de jeudi : chiffres du trimestre et planning",
      expected: { title: ["presentation|comite"], description: ["chiffres|trimestre"], dueDate: "2026-12-17" },
    },
    {
      sentence: "Envoyer les photos de Noël à mamie après-demain",
      expected: { title: ["photo"], description: null, dueDate: "2026-12-18" },
    },
    {
      sentence: "Book a table for dinner on Friday",
      expected: { title: ["table|restaurant|dinner"], description: null, dueDate: "2026-12-18" },
    },
    {
      sentence: "Valider les congés de l'équipe avant le 23/12",
      expected: { title: ["conge"], description: null, dueDate: "2026-12-23" },
    },
    {
      sentence: "Appeler l'assurance demain matin pour le dégât des eaux, numéro de dossier 4521",
      expected: { title: ["assurance"], description: ["4521"], dueDate: "2026-12-17" },
    },
    {
      sentence: "Trouver un baby-sitter pour samedi soir",
      expected: { title: ["baby"], description: null, dueDate: "2026-12-19" },
    },
    {
      sentence: "Faire le point avec Sophie mardi prochain sur le recrutement du développeur",
      expected: { title: ["sophie|point"], description: ["recrutement|developpeur"], dueDate: "2026-12-22" },
    },
    {
      sentence: "Ranger le garage un de ces jours",
      expected: { title: ["garage"], description: null, dueDate: null },
    },
  ],
};
