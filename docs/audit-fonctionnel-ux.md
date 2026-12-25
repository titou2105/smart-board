# Audit fonctionnel, contenu et UX — 25 décembre 2026

> Statut : **choix faits par Thomas le 25 décembre 2026** (D34 à D36), US dans le backlog (EPIC E19). Aucun code modifié.
> Méthode : app lancée en local avec des tâches et des mails fictifs, parcourue à 375 px et 1280 px, en français et en anglais.
> Complète l'audit technique du même jour (EPIC E17), sans le refaire.

## En bref
- **L'app fonctionne.** Ajouter, modifier, terminer, rouvrir, supprimer, relever les mails : tout aboutit, sans plantage ni erreur console.
- **Garder le cap, resserrer le périmètre.** La promesse « Dis-le, c'est rangé » tient. Mais l'app a gagné des sources
  de tâches plus vite que du confort quotidien. La suite devrait servir l'usage, pas une source de plus.
- **Refondre l'accueil, pas l'app.** Les mails y repoussent les tâches hors de l'écran. Le reste demande des retouches.

## Constats

### Majeurs
| # | Constat | Preuve |
|---|---|---|
| 1 | **Les tâches sont sous les mails.** Avec 5 propositions, la première tâche est à 1 508 px sur téléphone (presque 2 écrans). Sur ordinateur, le premier écran ne montre ni tâche ni bouton d'ajout. | [Capture](screenshots/audit-accueil-telephone.jpg) (ici avec 3 propositions) |
| 2 | **L'assistant de la démo ne montre pas la promesse.** « Appeler le garage vendredi prochain pour la révision » : toute la phrase va dans le titre, la date reste vide. Un recruteur voit un formulaire. Cela vient de l'assistant fictif (`src/lib/assistant/mock.ts`) ; le vrai n'a pas été testé ici. | [Capture](screenshots/audit-assistant-demo.jpg) |
| 3 | **Les actions réussissent en silence.** Une tâche ajoutée pour aujourd'hui s'est rangée à 1 125 px, hors écran, sans message. « Accepter » avec le filtre Perso fait disparaître la proposition : la tâche, sans catégorie, n'est visible que dans « Tout ». | Parcours téléphone et ordinateur |

### Moyens
| # | Constat | Preuve |
|---|---|---|
| 4 | **« Demain » peut avancer une échéance.** Un passeport prévu le 15 janvier passe au 26 décembre, sans message ni annulation. | Détail d'une tâche « Plus tard » |
| 5 | **La catégorie ne se corrige pas.** Elle n'existe qu'à l'ajout ; une tâche venue d'un mail n'en aura jamais. | Formulaires « Modifier » et « Accepter » |
| 6 | **« Accepter » a deux effets.** Avec une date, la tâche est créée. Sans date, un formulaire s'ouvre, curseur sur le titre, sans mettre en évidence la date à remplir. | Boîte de réception |
| 7 | **« Rejeter » est immédiat**, sans retour possible, et la proposition ne revient pas au relevé suivant. | Second relevé |

### Mineurs
- « 0 / 0 faites cette semaine » quand la seule tâche est la semaine prochaine. Le bilan suit la semaine civile, la liste suit 7 jours.
- Badge « En retard » ou « Aujourd'hui » répété sous le groupe du même nom.
- Liste vide : « Relever mes mails » passe avant « Ajouter une tâche », et aucun exemple de phrase n'aide à démarrer.
- Un mail fictif dit « jeudi, avant mercredi midi » mais propose toujours « dans 2 jours », soit dimanche le jour de l'audit (`src/mocks/proposals.ts`).
- Sur ordinateur, tout tient dans une colonne de 640 px ; la largeur restante ne sert pas.

### Ce qui marche bien
Regroupement par échéance, case à cocher en un geste, confirmation de suppression, messages « champ obligatoire »,
second relevé sans doublon, mode sombre, aucun débordement à 375 px.

## Contenu
**Textes.** Le ton est bon : court, clair, tutoiement. À corriger :
- **Promesse et écran divergent.** `docs/product.md` et le README annoncent des questions « une à la fois ». Depuis D26, l'app
  montre une fiche pré-remplie. Les questions une à une n'existent que dans `/tache`.
- **Vocabulaire à unifier.** « Carte » ou « tâche », « Relever », « Accepter ». Proposé : « tâche », « Chercher dans mes mails », « Ajouter ».
- **Erreurs trop techniques.** Certaines citent un fichier JSON, `ANTHROPIC_API_KEY` ou une commande npm. Proposé : dire quoi faire, garder le détail dans les journaux.

**Périmètre face à la vision.**
- Aucun des 5 critères de réussite n'est coché. L'URL publique existe et serait sans doute à cocher ; l'usage réel
  pendant 2 semaines, le plus important, n'est démontré nulle part.
- La description obligatoire freine la saisie : « Acheter du pain » n'en a pas besoin. À rediscuter (D2).
- Yahoo, agenda et partage ajoutent des entrées sans améliorer l'usage quotidien.

**Conclusion : garder le cap.** Pas de nouvelle source avant 2 semaines d'usage réel.

## UX : refonte ciblée de l'accueil
Le défaut est dans la structure de l'accueil : des retouches ne suffiraient pas. Le détail, les formulaires et la logique
se gardent. L'app suit encore l'ancien design (« Calme & précis ») ; US-17.4 prévoit le passage à « Verre & lumière ».
Autant faire les deux à la suite.

Maquettes : [atelier-accueil.html](design/atelier-accueil.html), téléphone et ordinateur, clair et sombre.

| Direction | Idée | Pour | Contre |
|---|---|---|---|
| **A. Capture d'abord** (recommandée) | Champ toujours visible, mails repliés en une ligne, liste par échéance | Tient la promesse, garde la vue connue (D14) | Moins guidée que B |
| B. Ma journée | Une tâche en avant, puis le jour, le reste replié | Dit quoi faire maintenant | Vue d'ensemble à un geste ; anticipe E11 |
| C. Deux espaces | Onglets « Tâches » et « À trier » | Très clair avec beaucoup de mails | Onglet oubliable, navigation en plus |

Le filtre Tout / Perso / Pro n'est pas dessiné ; il reste dans les trois directions.

## US retenues (EPIC E19 « Une app que j'ouvre chaque jour »)
| US | Contenu | Taille | Constats |
|---|---|---|---|
| 19.1 | Accueil selon la direction choisie, après US-17.4 | M | 1, mineurs |
| 19.2 | Confirmer chaque action, pouvoir annuler, « Demain » sans avancer une échéance | M | 3, 4, 7 |
| 19.3 | Corriger la catégorie partout, expliquer la date manquante à l'acceptation | S | 5, 6 |
| 19.4 | L'assistant de la démo comprend les dates courantes, en français et en anglais | S | 2 |
| 19.5 | Accorder textes, erreurs, README et vision | S | Contenu, mineurs |
| 19.6 | Rendre la description facultative | M | Contenu |

Ordre conseillé : 19.2, 19.3, 19.6, 17.4, 19.1, 19.4, 19.5. Les US 17.1 à 17.3 restent utiles, sans changement.

## Décisions prises : 1a, 2a, 3a, 4a
1. **Cap** : a) usage quotidien d'abord, aucune nouvelle source avant 2 semaines d'usage réel (recommandé) ; b) continuer à ajouter des sources.
2. **Accueil** : a) direction A (recommandé) ; b) B ; c) C ; d) retouches seulement.
3. **Description** : a) facultative, échéance toujours obligatoire (recommandé) ; b) obligatoire comme aujourd'hui.
4. **Yahoo (US-8.4 et 8.5)** : a) laisser « Après l'horizon », comme décidé en D33 (recommandé) ; b) abandonner.

## Non vérifié
- Connexion par e-mail, vrai Gmail, relevé quotidien en ligne, synchronisation téléphone / ordinateur.
- Vrai assistant Claude : non relancé. Un vrai téléphone et un lecteur d'écran : non testés (largeur simulée).
- Usage réel de Thomas : aucune donnée réelle consultée.
