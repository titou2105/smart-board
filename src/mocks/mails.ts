import type { Mail } from "@/core/mail";

/**
 * One sample email, dated "hours before now" so the demo never looks stale.
 * `needsAction` only exists in the sample data: it tells the tests (and later US-7.2)
 * which emails a good assistant should turn into a task. A real mailbox has no such flag.
 */
interface SampleMail extends Omit<Mail, "receivedAt" | "url"> {
  hoursAgo: number;
  needsAction: boolean;
  /** Already opened in the mailbox: the daily scan skips it (US-7.7). Absent: unread. */
  read?: true;
}

// Made-up emails only: the demo is public, so nothing here may reveal anything about Thomas.
// Addresses use example.com / example.org, domains reserved for examples.
const SAMPLE_MAILS: SampleMail[] = [
  {
    id: "m01",
    from: "Cabinet dentaire du Parc <rdv@dentiste-du-parc.example.com>",
    subject: "Confirmez votre rendez-vous du jeudi 10 h",
    snippet: "Bonjour, merci de confirmer votre rendez-vous de contrôle en cliquant sur le lien ci-dessous avant mercredi midi.",
    hoursAgo: 2,
    needsAction: true,
    read: true,
  },
  {
    id: "m02",
    from: "Newsletter Le Petit Jardinier <news@petit-jardinier.example.com>",
    subject: "5 bulbes à planter avant les gelées",
    snippet: "Tulipes, narcisses, crocus… Notre sélection de la semaine pour un printemps fleuri.",
    hoursAgo: 4,
    needsAction: false,
    read: true,
  },
  {
    id: "m03",
    from: "Énergie Plus <factures@energie-plus.example.com>",
    subject: "Votre facture de novembre est disponible",
    snippet: "Montant : 84,20 €. Date limite de paiement : dans 10 jours. Retrouvez le détail dans votre espace client.",
    hoursAgo: 6,
    needsAction: true,
  },
  {
    id: "m04",
    from: "Claire Martin <claire.martin@example.org>",
    subject: "Dîner samedi ?",
    snippet: "Coucou ! On fait un dîner samedi soir à la maison. Tu peux me dire d'ici jeudi si tu viens, et si tu amènes un dessert ?",
    hoursAgo: 9,
    needsAction: true,
  },
  {
    id: "m05",
    from: "ColisRapide <suivi@colisrapide.example.com>",
    subject: "Votre colis a été livré",
    snippet: "Votre colis n° 4821 a été déposé dans votre boîte aux lettres à 11 h 42.",
    hoursAgo: 12,
    needsAction: false,
  },
  {
    id: "m06",
    from: "École Jules-Ferry <secretariat@ecole-jules-ferry.example.org>",
    subject: "Autorisation de sortie au musée à rendre",
    snippet: "Madame, Monsieur, merci de signer et de rendre l'autorisation de sortie jointe avant vendredi, accompagnée de 6 €.",
    hoursAgo: 20,
    needsAction: true,
  },
  {
    id: "m07",
    from: "Ciné Lumière <programme@cine-lumiere.example.com>",
    subject: "Les sorties de la semaine",
    snippet: "Trois nouveaux films à l'affiche cette semaine, et une avant-première mardi soir.",
    hoursAgo: 26,
    needsAction: false,
  },
  {
    id: "m08",
    from: "Assurances Horizon <contact@assurances-horizon.example.com>",
    subject: "Pièce manquante pour votre dossier sinistre",
    snippet: "Pour traiter votre déclaration de dégât des eaux, il nous manque une photo de la facture de réparation. Merci de la déposer en ligne.",
    hoursAgo: 30,
    needsAction: true,
  },
  {
    id: "m09",
    from: "Banque Populaire du Coin <alertes@banque-du-coin.example.com>",
    subject: "Votre relevé mensuel est disponible",
    snippet: "Votre relevé de compte de novembre est consultable dans votre espace en ligne.",
    hoursAgo: 34,
    needsAction: false,
  },
  {
    id: "m10",
    from: "Marc Dubois <marc.dubois@example.org>",
    subject: "Re: prêt de la perceuse",
    snippet: "Salut, merci encore pour la perceuse ! Je te la rends ce week-end, dis-moi quand tu es chez toi.",
    hoursAgo: 40,
    needsAction: true,
  },
  {
    id: "m11",
    from: "Club de tennis Les Platanes <club@tennis-platanes.example.org>",
    subject: "Renouvellement de votre licence",
    snippet: "Votre licence expire le 31 décembre. Pensez à la renouveler en ligne pour continuer à réserver des courts.",
    hoursAgo: 50,
    needsAction: true,
  },
  {
    id: "m12",
    from: "BoutiqueMaison <commandes@boutiquemaison.example.com>",
    subject: "Confirmation de votre commande n° 10293",
    snippet: "Merci pour votre commande ! Livraison estimée sous 3 à 5 jours ouvrés.",
    hoursAgo: 58,
    needsAction: false,
  },
  {
    id: "m13",
    from: "Mairie de Belleville-sur-Loire <etat-civil@mairie-belleville.example.org>",
    subject: "Votre carte d'identité est prête",
    snippet: "Votre carte nationale d'identité peut être retirée à l'accueil de la mairie, sur rendez-vous, dans un délai de 3 mois.",
    hoursAgo: 70,
    needsAction: true,
  },
  {
    id: "m14",
    from: "Podcast Hebdo <bonjour@podcast-hebdo.example.com>",
    subject: "Nouvel épisode : bien dormir en hiver",
    snippet: "Cette semaine, une médecin du sommeil répond à vos questions sur la fatigue de saison.",
    hoursAgo: 80,
    needsAction: false,
  },
  {
    id: "m15",
    from: "Garage Central <atelier@garage-central.example.com>",
    subject: "Rappel : contrôle technique à prévoir",
    snippet: "Le contrôle technique de votre véhicule arrive à échéance le mois prochain. Répondez à ce mail pour prendre rendez-vous.",
    hoursAgo: 96,
    needsAction: true,
  },
  {
    id: "m16",
    from: "Réseau Pro <notifications@reseau-pro.example.com>",
    subject: "Vous avez 3 nouvelles invitations",
    snippet: "Julie, Paul et 1 autre personne souhaitent rejoindre votre réseau.",
    hoursAgo: 110,
    needsAction: false,
  },
  {
    id: "m17",
    from: "Sophie Leroy <sophie.leroy@example.org>",
    subject: "Photos des vacances",
    snippet: "Voici le lien vers l'album, il y en a de très belles du coucher de soleil ! Bises.",
    hoursAgo: 130,
    needsAction: false,
  },
  {
    id: "m18",
    from: "Impôts — espace particulier <ne-pas-repondre@impots.example.org>",
    subject: "Un nouveau document est disponible",
    snippet: "Votre avis de taxe d'habitation est disponible dans votre espace. Paiement à effectuer avant le 15 du mois prochain.",
    hoursAgo: 150,
    needsAction: true,
  },
  {
    id: "m19",
    from: "Appli Météo <info@appli-meteo.example.com>",
    subject: "Vigilance orange : vent fort ce soir",
    snippet: "Des rafales jusqu'à 100 km/h sont attendues dans votre région à partir de 20 h.",
    hoursAgo: 170,
    needsAction: false,
  },
  {
    id: "m20",
    from: "Librairie des Quais <contact@librairie-quais.example.com>",
    subject: "Votre livre réservé vous attend",
    snippet: "Le livre que vous avez réservé est arrivé. Il vous attend en caisse pendant 15 jours.",
    hoursAgo: 190,
    needsAction: true,
  },
];

/** A sample email as the app sees it, plus the flag used by the tests. */
export type SampleMailWithFlag = Mail & { needsAction: boolean; read?: true };

/** The sample emails, dated relative to `now` (newest first), with a fake link to each original. */
export function buildSampleMails(now: Date): SampleMailWithFlag[] {
  return SAMPLE_MAILS.map(({ hoursAgo, ...mail }) => ({
    ...mail,
    receivedAt: new Date(now.getTime() - hoursAgo * 60 * 60 * 1000).toISOString(),
    url: `https://mail.example.com/messages/${mail.id}`,
  })).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}
