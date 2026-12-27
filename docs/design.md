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
- Où elle apparaît : l'action principale (« Dis ta tâche… », « Ranger la tâche »), la case cochée, le badge
  « En cours », la barre de progression de la semaine, le filtre actif, le focus, et les halos du fond. Nulle part ailleurs.
- La lueur (`shadow-glow`) est réservée à l'action principale et au filtre actif.
- Le rose est la seconde teinte des halos de la base. Il ne sert qu'à la fin du dégradé de la barre de la semaine.

## Écrans clés
| Écran | Action principale | Données affichées | États prévus |
|---|---|---|---|
| **Mes tâches** (vue par défaut, direction A) | Ajouter une tâche (« Dis ta tâche… », barre fixe en bas sur téléphone, champ en haut sur ordinateur) | Bilan de la semaine (faites / prévues, en cours) ; filtre Tout / Perso / Pro ; sections En retard, Aujourd'hui, Dans les 7 jours, Plus tard ; par ligne : case ronde, titre, échéance relative (« Demain », « ven. 20 nov. »), badge « En cours » plein, catégorie ; tâches faites repliées en bas | chargement (squelette), vide (« Rien à faire ici »), erreur (fichier invalide), succès (toast « Bien joué ✓ ») |
| **Détail d'une tâche** (feuille montante sur téléphone, panneau latéral sur ordinateur) | Marquer comme faite | Titre, description, échéance en toutes lettres, statut, origine (assistant ou à la main) ; actions secondaires « Commencer », « Demain » | — |
| **Nouvelle tâche** (feuille / panneau) | Ranger la tâche | Conversation : l'assistant demande ce qui manque (échéance, contexte), réponses rapides en puces, aperçu final avec la catégorie | question suivante, aperçu, annulation |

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
  de section, message d'erreur), et la date d'une tâche en retard reste en couleur de texte. Pourquoi : sinon le contraste
  passe sous 4,5:1. Même raison pour le titre de la boîte de réception, en gris et non en indigo.
- 2026-12-27 — Détail et formulaire sont sur fond plein, sans verre. Pourquoi : ce sont des textes à lire et des champs à remplir.

Les classes partagées (carte, boutons, badges, erreurs) sont dans `src/components/styles.ts` : un changement d'habillage se fait là.
