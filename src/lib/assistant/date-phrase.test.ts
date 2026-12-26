import { describe, expect, it } from "vitest";
import { extractDatePhrase } from "./date-phrase";

/** Wednesday, the same reference day as the assistant evaluation (src/mocks/assistant-eval-cases.ts). */
const TODAY = "2026-12-16";

describe("extractDatePhrase", () => {
  it.each([
    // The sentence of the audit (US-19.4)
    ["Appeler le garage vendredi prochain pour la révision", "2026-12-18", "Appeler le garage pour la révision"],
    // Today, tomorrow
    ["Payer le loyer aujourd'hui", "2026-12-16", "Payer le loyer"],
    ["Sortir les poubelles ce soir", "2026-12-16", "Sortir les poubelles"],
    ["Payer la facture demain", "2026-12-17", "Payer la facture"],
    ["Demain, appeler le garage", "2026-12-17", "Appeler le garage"],
    ["Appeler l'assurance demain matin pour le dégât des eaux", "2026-12-17", "Appeler l'assurance pour le dégât des eaux"],
    ["Envoyer les photos après-demain", "2026-12-18", "Envoyer les photos"],
    // Weekdays
    ["Appeler le plombier avant vendredi pour la fuite", "2026-12-18", "Appeler le plombier pour la fuite"],
    ["Répondre à Marc d'ici lundi", "2026-12-21", "Répondre à Marc"],
    ["Rendre le dossier mercredi", "2026-12-23", "Rendre le dossier"],
    ["Préparer le comité de jeudi : chiffres et planning", "2026-12-17", "Préparer le comité : chiffres et planning"],
    ["Rendre le livre vendredi de la semaine prochaine", "2026-12-25", "Rendre le livre"],
    ["Appeler le garage vendredi à 14h", "2026-12-18", "Appeler le garage à 14h"],
    ["Appeler le garage vendredi 14 h", "2026-12-18", "Appeler le garage 14 h"],
    ["Rendre le rapport vendredi au plus tard", "2026-12-18", "Rendre le rapport"],
    // Precise dates
    ["Acheter un cadeau le 20 décembre", "2026-12-20", "Acheter un cadeau"],
    ["Réserver l'hôtel à Lyon, au plus tard le 8 janvier", "2027-01-08", "Réserver l'hôtel à Lyon"],
    ["Poster les vœux avant le 1er janvier 2027", "2027-01-01", "Poster les vœux"],
    ["Partir en vacances le 3 août", "2027-08-03", "Partir en vacances"],
    ["Voir le dentiste vendredi 18 décembre", "2026-12-18", "Voir le dentiste"],
    ["Voir le dentiste vendredi le 8 janvier", "2027-01-08", "Voir le dentiste"],
    ["Appeler le garage la semaine prochaine vendredi", "2026-12-25", "Appeler le garage"],
    ["Réserver pour le week-end du 20 décembre", "2026-12-20", "Réserver pour le week-end"],
    ["Rendre le dossier avant la fin de vendredi", "2026-12-18", "Rendre le dossier"],
    ["Rendre le dossier le 20 déc. à midi", "2026-12-20", "Rendre le dossier à midi"],
    ["Valider les congés avant le 23/12", "2026-12-23", "Valider les congés"],
    ["Valider les congés le 5/1/2027", "2027-01-05", "Valider les congés"],
    ["Fêter l'anniversaire le 29 février", "2028-02-29", "Fêter l'anniversaire"],
  ])("reads French: %s", (sentence, dueDate, rest) => {
    expect(extractDatePhrase(sentence, TODAY)).toEqual({ dueDate, rest });
  });

  it.each([
    ["Pay the rent today", "2026-12-16", "Pay the rent"],
    ["Call the garage tomorrow morning about the brakes", "2026-12-17", "Call the garage about the brakes"],
    ["Send the photos the day after tomorrow", "2026-12-18", "Send the photos"],
    ["Call the garage next Friday for the service", "2026-12-18", "Call the garage for the service"],
    ["Book a table for dinner on Friday", "2026-12-18", "Book a table for dinner"],
    ["Send the report by monday", "2026-12-21", "Send the report"],
    ["Buy a gift on December 20", "2026-12-20", "Buy a gift"],
    ["Buy a gift by the 20th of December", "2026-12-20", "Buy a gift"],
    ["Renew the passport before Friday, January 8th, 2027", "2027-01-08", "Renew the passport"],
    ["Renew the passport by 2027-01-08", "2027-01-08", "Renew the passport"],
    ["Call Bob next week on Friday", "2026-12-25", "Call Bob"],
    ["Call Bob on Dec. 20", "2026-12-20", "Call Bob"],
    ["Finish the slides by the end of Friday", "2026-12-18", "Finish the slides"],
    ["Pay the invoice by 12/23", "2026-12-23", "Pay the invoice"],
  ])("reads English: %s", (sentence, dueDate, rest) => {
    expect(extractDatePhrase(sentence, TODAY)).toEqual({ dueDate, rest });
  });

  it.each([
    "Renouveler mon passeport",
    "Ranger le garage un de ces jours",
    "Relire le compte rendu de vendredi dernier",
    "Arroser les plantes chaque lundi",
    "Rappeler Léa après le 20 décembre",
    "Voir le dentiste vendredi 8",
    "Classer la facture du 3 mars 2020",
    "Classer la facture du vendredi 3 mars 2020",
    "Rendre le dossier le 31 novembre",
    "Acheter 1/2 pastèque",
    "Préparer le Black Friday",
    "Appeler Léa samedi ou dimanche",
    "Passer au garage entre lundi et mercredi",
    "Partir entre le 20 décembre et le 3 janvier",
    "Déplacer la réunion de vendredi à lundi",
    "Poser congés du 21 au 24 décembre",
    "Poser congés du 21 décembre au 2 janvier",
    "Appeler lundi, mardi ou mercredi",
    "Appeler lundi/mardi",
    "Appeler demain ou après-demain",
    "Arroser un lundi sur deux",
    "Voir le dentiste vendredi le 8",
    "Appeler vendredi de la semaine d'après",
    "Payer la facture du 3 décembre",
    "Vacation from Dec 20 to Jan 3",
    "Holiday December 20-27",
    "Call Bob Friday the 8th",
    "Call Bob the Friday after next",
    "Pay rent every other Friday",
    "Water the plants every Monday",
    "Prepare Friday's meeting",
    "Set up the 24/7 support",
  ])("finds no due date and keeps the whole sentence: %s", (sentence) => {
    expect(extractDatePhrase(sentence, TODAY)).toEqual({ dueDate: null, rest: sentence });
  });

  it("takes the first of two dates, and leaves the other in the title", () => {
    expect(extractDatePhrase("Préparer demain la réunion de lundi", TODAY)).toEqual({
      dueDate: "2026-12-17",
      rest: "Préparer la réunion de lundi",
    });
  });

  it("sees a recent past across the new year", () => {
    expect(extractDatePhrase("Payer la facture du 20 décembre", "2027-01-10").dueDate).toBeNull();
    expect(extractDatePhrase("Payer le loyer le 5 janvier", "2026-12-27").dueDate).toBe("2027-01-05");
  });

  it("leaves nothing for the title when the sentence is only a date", () => {
    expect(extractDatePhrase("vendredi", TODAY)).toEqual({ dueDate: "2026-12-18", rest: "" });
  });

  it("reads accents typed as two characters", () => {
    expect(extractDatePhrase("Partir le 3 août".normalize("NFD"), TODAY).dueDate).toBe("2027-08-03");
  });
});
