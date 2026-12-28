---
# Lu par build.mjs. Accent : un nom (indigo, teal, pink, blue, orange, violet) ou une couleur "#rrggbb".
# Avec une couleur sur mesure, ajoute accentDark (version claire pour le mode sombre).
accent: indigo
---

# Smart Board — Design

> Déclinaison du design system commun (`~/projets/harnais/global/skills/design/`, « Verre & lumière », depuis l'US-17.4).
> Tout ce qui n'est pas écrit ici suit la base : `principles.md` et `tokens.json`.
> Thème généré : `node ~/projets/harnais/global/skills/design/build.mjs` (ne pas retoucher le fichier généré).
> Atelier qui a fixé ces choix : `docs/design/atelier.html` (US-2.1, 2026-11-16), direction **A** retenue pour la structure
> (les couleurs et la police de cet atelier sont celles de l'ancien design).

## Personnalité
3 adjectifs qui guident les arbitrages visuels : **rangé**, **rassurant**, **rapide**.
En une phrase : en ouvrant l'app, Thomas voit tout de suite où il en est cette semaine et quoi faire ensuite,
sans bruit ; ajouter une tâche se fait en une phrase, à une main, sur le téléphone.

## Accent
- Couleur : **indigo** (accent par défaut de la base) — calme et pro, cohérent avec un outil qu'on ouvre plusieurs fois
  par jour. Choix par défaut : teal et violet ont été montrés, Thomas n'a pas tranché ; à revoir sans coût (une ligne ici).
- Où elle apparaît : l'action principale (« Ajouter », « Ajouter une tâche », « Préparer la tâche », « Enregistrer »), la case cochée, le badge
  « En cours », la barre de progression de la semaine, le filtre actif, le focus, et les halos du fond.
  En version douce : le badge « Aujourd'hui », le bouton « Ajouter » d'une proposition, le nombre de propositions, et dans le formulaire ce que l'assistant a déduit ou demande.
  Nulle part ailleurs.
- La lueur (`shadow-glow`) est réservée à l'action principale et au filtre actif.
- Le rose est la seconde teinte des halos de la base. Il ne sert qu'à la fin du dégradé de la barre de la semaine.

## Écrans clés
| Écran | Action principale | Données affichées | États prévus |
|---|---|---|---|
| **Mes tâches** (vue par défaut, « Capture d'abord », US-19.1) | Champ « Dis ta tâche… » et « Ajouter » (fixe en bas sur téléphone, en haut sur ordinateur) ; sans assistant, bouton « Ajouter une tâche » | Bilan de la semaine (faites / prévues, en cours) : une ligne sous le titre, ou une carte à droite sur ordinateur ; filtre Tout / Perso / Pro ; sections En retard, Aujourd'hui, Dans les 7 jours, Plus tard ; par ligne : case ronde, titre, échéance (pas sous « Aujourd'hui »), badge « En cours » plein, catégorie ; tâches faites repliées en bas | chargement (texte), vide, erreur, succès (message « Tâche terminée » avec « Annuler ») |
| **À trier depuis tes mails** (une ligne repliée dans « Mes tâches » ; à droite de la liste sur ordinateur) | Ajouter (ou « Choisir une date » si elle manque) | Nombre de propositions, « Voir » / « Fermer » ; à l'intérieur, le dernier relevé automatique, « Chercher dans mes mails » et, par proposition : expéditeur et lien vers le mail, titre, description, échéance, catégorie ; actions « Modifier » et « Rejeter » | aucune proposition, échéance manquante, modification, erreur ; les alertes « Gmail n'est pas connecté » et « relevé automatique en panne » (plus de 36 h) restent au-dessus de la ligne, visibles sans l'ouvrir |
| **Détail d'une tâche** (feuille montante sur téléphone, panneau latéral sur ordinateur) | Marquer comme faite | Titre, badge « En retard » ou « Aujourd'hui », description, échéance en toutes lettres, statut, catégorie, origine ; actions secondaires « Commencer », « Demain », « Modifier », « Supprimer » | confirmation avant suppression |
| **Nouvelle tâche** (feuille / panneau) | Préparer la tâche, puis Enregistrer | Une phrase, puis un formulaire pré-rempli : ce qui est déduit est marqué « Déduit, à vérifier », ce qui manque « À compléter » ; « Remplir à la main » reste possible | préparation, champ manquant, erreur de l'assistant |
| **Connexion** (en ligne seulement) | Recevoir le lien | E-mail | envoi, lien envoyé, adresse invalide, lien expiré |
| **Page introuvable** et **page d'erreur** (US-17.2 ; même mise en page que la connexion) | Voir mes tâches ; Réessayer | Ce qui s'est passé et quoi faire, sans détail technique | clair, sombre |

Interactions retenues : cocher en un geste depuis la liste ; tout le reste (en cours, reporter, modifier) depuis le détail.

## Choix spécifiques (écarts à la base)
- 2026-11-16 — Le badge « En cours » est **plein** (fond accent) et non sur fond doux. Pourquoi : Thomas veut voir
  d'un coup d'œil ce qui est commencé ; c'est un état central de son usage, pas un détail.
- 2026-11-16 — Les lignes de tâches sont regroupées dans une carte par section (pas une carte par tâche). Pourquoi :
  rester dense avec 10 à 30 tâches ouvertes, tout en gardant les sections lisibles.
- 2026-12-27 — Les cartes sont en verre **sans flou** (`glass-still`, dans `globals.css`). Pourquoi : la base limite le flou
  à 3 couches par écran, et une liste a plus de cartes que ça. Le flou reste aux éléments flottants (message après action, voile).
- 2026-12-27 — Le rose du dégradé est écrit dans `globals.css` (`--halo-secondary`), copié de `halo.secondary` de
  `tokens.json`. Pourquoi : le thème généré ne l'expose pas encore seul. À supprimer le jour où `build.mjs` le fournit.
- 2026-12-27 — Le rouge n'est jamais posé directement sur le verre ou le halo : il a son fond doux (badge « En retard », titre
  de section, message d'erreur), et dans la liste la date d'une tâche en retard reste en couleur de texte
  (elle est rouge dans le détail, qui est sur fond plein). Pourquoi : sinon le contraste
  passe sous 4,5:1. Même raison pour le titre de la boîte de réception, en gris et non en indigo.
- 2026-12-27 — Détail et formulaire sont sur fond plein, sans verre. Pourquoi : ce sont des textes à lire et des champs à remplir.
  Même raison pour les champs posés sur une carte (connexion, catégorie d'une proposition) : fond plein `bg-background`.
- 2026-12-27 — L'accueil passe sur deux colonnes à partir de 1024 px (`lg`) : liste à gauche (deux tiers), bilan et mails à droite.
  En dessous, une seule colonne. Au clavier, les mails passent avant la liste, comme sur téléphone. Pourquoi : les tâches d'abord (D35), et une colonne de côté trop étroite rend les propositions illisibles.
- 2026-12-27 — Liste vide, sur téléphone : le message d'ajout passe visuellement avant les mails (`order-first`) ; au clavier et au lecteur d'écran, les mails restent lus avant. Pourquoi : la page garde un seul ordre dans le code, et la ligne des mails est courte (US-19.5).
- 2026-12-27 — Le champ d'ajout est sur fond plein, sans verre, avec l'ombre des éléments flottants. Pourquoi : la liste défile
  dessous sur téléphone. Le message après action se place juste au-dessus.

Les classes partagées (carte, boutons, badges, erreurs) sont dans `src/components/styles.ts` : un changement d'habillage se fait là.
