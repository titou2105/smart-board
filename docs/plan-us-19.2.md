# Plan de l'US-19.2 — confirmer et annuler

> Validé par Thomas le 25 décembre 2026 (accord pour tout le cycle : commits, push, PR, fusion si CI verte).
> Fichier de travail : à supprimer avant la PR.

## Comportement
Message en bas de l'écran, au-dessus de « Ajouter une tâche » sur téléphone. Environ 10 s, en pause au survol ou au focus, bouton ✕.

| Action | Message | Bouton |
|---|---|---|
| Ajouter, accepter | « Tâche ajoutée » | Voir |
| Idem, masquée par le filtre | « Tâche ajoutée, masquée par le filtre Pro » | Voir |
| Terminer | « Tâche terminée » | Annuler |
| Reporter | « Reportée à demain » | Annuler |
| Rejeter | « Proposition rejetée » | Annuler |

- « Voir » ouvre le détail (`?task=<id>`) et enlève le filtre s'il masque la tâche.
- « Annuler » remet l'état exact (« en cours » redevient « en cours »). Un échec d'annulation s'affiche.
- « Demain » : seulement si l'échéance est aujourd'hui ou passée ; refusé aussi côté serveur.
- « Commencer » et « Rouvrir » : message et « Annuler » aussi. « Supprimer » ne change pas.

## Étapes
1. **Logique et stockage, avec tests** : règle de « Demain » dans `src/core/due-groups.ts` ; `restore(id)` dans `ProposalRepository`
   (`src/core/proposal.ts`), pour les trois stockages :
   - `supabase` : remettre `handled_at` à null (le droit `update (handled_at)` existe : pas de migration) ;
   - `demo` : retirer l'id du cookie ;
   - `file` : `removeProposal` efface la proposition, donc garder les dernières rejetées dans un champ facultatif du fichier.
2. **Message** : composant maison, sans nouveau paquet, couleurs du thème, `role="status"` toujours présent dans la page.
3. **Branchement** : `actions.ts` (renvoyer l'id créé et l'état précédent ; actions d'annulation qui vérifient leurs entrées,
   et la session pour `restore`, comme `rejectProposal`), `check-button.tsx`, `task-detail-dialog.tsx`, `add-task-dialog.tsx`,
   `proposal-inbox.tsx` ; textes dans `messages/fr.json` et `en.json`.
4. **Vérification** : chaque critère dans le navigateur, données fictives, 375 px et ordinateur, clair et sombre, clavier.
5. **Livraison** : backlog, « Où on en est », `relecteur`, PR, fusion.

## À savoir
- Supabase : testé avec de fausses réponses, jamais sur la vraie base.
- `npm run check` échoue en local à cause de `.claude/worktrees/chore-audit-891828` (hors plan, ne pas y toucher). Lancer en parallèle
  `npm run lock:check`, `npm run typecheck`, `npx eslint --ignore-pattern '.claude/**'` et `npx vitest run --exclude '.claude/**' --exclude '**/node_modules/**'`.
