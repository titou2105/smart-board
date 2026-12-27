# Smart Board

@AGENTS.md

## En une phrase
Un tableau de to-do façon Trello, pour un actif débordé (Thomas d'abord) : on dit sa tâche en une phrase,
l'assistant prépare la tâche, montre ce qui manque (titre, échéance) et la range, complète, dans le tableau.

## Stack
- Next.js 16 (App Router) + TypeScript + Tailwind 4 + shadcn/ui
- Tests : Vitest. Scripts : tsx.
- Données : fichier local `data/tasks.json` (M1-M2), puis Supabase au M3 (accès téléphone) ; démo sur données fictives
- Saisie : commande Claude Code `/tache` (M1), puis assistant dans l'app : Claude Code headless, puis API Claude (`LLM_PROVIDER`)
- Mobile plus tard : Expo, en réutilisant `src/core/`

## Commandes
- Tout vérifier : `npm run check` (types + lint + tests ; lancé aussi par la CI GitHub à chaque push)
- Lancer en local : `npm run dev` (http://localhost:3000)
- Cockpit produit : skill `/cockpit` du harnais. Régénérer : `node ~/projets/harnais/global/skills/cockpit/build.mjs`,
  puis ouvrir `docs/cockpit/index.html` (double-clic).
- Tests : `npm test` · Types : `npm run typecheck` · Linter : `npm run lint` · Build : `npm run build`
- Ajouter un composant shadcn : `npx shadcn@latest add <composant>`
- Vérifier le fichier de tâches : `npm run tasks:check` (à lancer après chaque écriture dans `data/tasks.json`)
- Copier le backlog dans GitHub Issues : `npm run issues:sync` (`-- --dry-run` pour simuler) ; relancer après chaque fusion qui touche le backlog
- Ajouter des tâches : skill `/tache` (`.claude/skills/tache/`), qui appelle `npm run --silent tasks:list` puis `tasks:add` (JSON sur l'entrée standard)
- Remplir la boîte de réception avec les propositions fictives : `npm run proposals:seed` (`PROPOSALS_FILE` pour un autre fichier)
- Copier une fois `data/tasks.json` dans Supabase : `npm run tasks:import` (guide : `docs/supabase.md`)
- Évaluer l'assistant sur 20 phrases (`src/mocks/assistant-eval-cases.ts`) : `npm run assistant:eval` (mock) ou `-- --provider claude-code` (vrai, gratuit)
- Évaluer le relevé des mails sur les 20 mails fictifs : `npm run detection:eval` (`-- --provider claude` : 0,12 centime)

## Structure
- `src/core/` — logique métier **pure** (aucun import React/Next) : type `Task`, champs obligatoires,
  `findMissingFields`, interface `TaskAssistant`. Réutilisable telle quelle par la future app mobile.
- `src/lib/tasks/` — implémentations de `TaskRepository` (`file`, `supabase`, et `demo` : cookie du visiteur) ; `getTaskRepository()`
  choisit selon `DATA_PROVIDER` (`storage.ts` : même choix pour les scripts). Table : `supabase/schema.sql`. `src/components/task-list.tsx` — vue par échéance ; `capture*.tsx` — champ d'ajout de l'accueil ; `inbox*.tsx` — mails à trier.
- `src/lib/assistant/` — implémentations de l'assistant (`mock`, `claude-code`, `claude`) ; `getTaskAssistant()`
  choisit selon `LLM_PROVIDER`. Côté serveur uniquement.
- `src/lib/proposals/` — tâches proposées en attente (`file` : `data/proposals.json`, `supabase` : tables `proposals` et `scanned_mails`, `demo` : cookie) ; `getProposalRepository()` (D32).
- `src/lib/detection/` — repérage des tâches dans les mails (`mock`, `claude-code`, `claude`) ; `getMailTaskDetector()` suit `LLM_PROVIDER`.
- `src/lib/mail/` — lecture des mails (`mock`, `gmail` ; `yahoo` attend US-8.4) ; `getMailReader()` choisit selon `MAIL_PROVIDER`, toujours `mock` en démo.
- `src/mocks/` — données fictives réalistes (`tasks.ts` : tableau d'exemple, `mails.ts` : boîte mail fictive).
- `src/app/[locale]/` — pages et routes (la langue n'apparaît pas dans l'URL) ; `src/components/ui/` — composants shadcn.
- `src/i18n/` + `src/proxy.ts` — langues (en, fr), détection de la langue du navigateur ; `messages/` — textes de
  l'interface. **Aucun texte en dur dans les écrans** : tout passe par `messages/en.json` et `messages/fr.json`.
- `docs/product.md` — la vision (texte). `docs/cockpit/backlog.json` — jalons, EPIC, US, décisions, risques
  (source de vérité). `docs/cockpit/index.html` — cockpit généré, ne pas modifier à la main.

## Variables d'environnement
Voir `.env.example`. Copier en `.env.local`. Ne jamais commiter `.env.local`.
`DATA_PROVIDER=mock|file|supabase` : `mock` (défaut) affiche les tâches fictives, `file` les vraies tâches de `data/tasks.json`, `supabase` les mêmes en ligne (`SUPABASE_URL`/`SUPABASE_SECRET_KEY`, côté serveur, voir docs/supabase.md).
`LLM_PROVIDER=none|mock|claude-code|claude` : l'assistant de « Ajouter une tâche » et du relevé des mails ; vide = `mock`, sauf avec `DATA_PROVIDER=supabase` où c'est `none` (D25). `claude-code` appelle `claude -p` en local (refusé en ligne) ; `claude` = API payante (`ASSISTANT_MODEL`, plafond `ASSISTANT_DAILY_LIMIT`, jamais sur la démo, voir docs/claude-api.md).
`CRON_SECRET` : en ligne seulement, protège `/api/cron/scan-mails`, le relevé quotidien des mails non lus (`vercel.json`, `src/lib/mail/daily-scan.ts`, voir docs/gmail.md).
`MAIL_PROVIDER=mock|gmail|yahoo` : `mock` (défaut, et forcé en démo) lit des mails fictifs ; `gmail` lit ta boîte (`GOOGLE_CLIENT_ID`/`SECRET`, voir docs/gmail.md) ; `yahoo` arrive avec US-8.4.
`ANTHROPIC_API_KEY` reste côté serveur : jamais de préfixe `NEXT_PUBLIC_`.

## Conventions du projet
- Toute source externe (LLM, stockage) passe par une interface dans `src/core/`, avec une implémentation mock.
- Code, commentaires de code et README en anglais ; commits et docs en français ; interface en anglais et en français (`messages/`).
- Quand une US change de statut, mettre à jour `docs/cockpit/backlog.json` puis régénérer le cockpit.
- **Fichier de verrouillage** : sous Windows, `npm install` retire de `package-lock.json` des paquets propres à Linux
  (`@emnapi/*`), et la CI (`npm ci` sous Linux) échoue. `npm run check` le détecte (`lock:check`). Pour ajouter un
  paquet : repartir du `package-lock.json` de `main` et n'y ajouter que l'entrée du nouveau paquet (cf. US-2.4),
  puis vérifier avec `npm run lock:check`.

## Où on en est
2026-12-27 — M3 terminé, sans Yahoo (D33) : US-8.4 et 8.5 passées dans « Après l'horizon ». Relevé automatique des mails chaque matin à 6 h (US-7.7, docs/gmail.md). Audits terminés : technique (PR 105 à 108), fonctionnel et UX (`docs/audit-fonctionnel-ux.md`).
À contrôler : le premier relevé réel, dans Vercel → Logs (`[daily scan]`). Démo : tâche `scan-mails` à désactiver dans Vercel (sinon un échec 401 par jour, sans effet).
US-19.2 livrée (message après chaque action, avec « Annuler » ou « Voir » : `src/components/notice.tsx`). US-19.3 livrée (catégorie modifiable sur une tâche et une proposition). US-19.6 livrée (description facultative ; migration Supabase 007 lancée avant la fusion). US-19.4 livrée (l'assistant fictif comprend les dates : `src/lib/assistant/date-phrase.ts`). US-17.4 livrée (design « Verre & lumière » ; classes partagées dans `src/components/styles.ts`, écarts dans `docs/design.md` ; à regarder sur un vrai téléphone). US-19.1 livrée (accueil « Capture d'abord » : champ d'ajout toujours visible, mails repliés en une ligne, deux colonnes sur ordinateur ; clavier d'un vrai iPhone à tester). Ensuite : 19.5 (EPIC E19). Cap (D34) : pas de nouvelle source avant 2 semaines d'usage réel.
Client Google Web « smart-board en ligne » : 2ᵉ compte Google, projet « My First Project ».
Blocages : SMTP gratuit Supabase = environ 2 mails par heure. Supabase gratuit se met en pause après 7 jours sans usage. Gmail en mode Test : reconnexion tous les 7 jours.

## Décisions
Dans `docs/decisions.md` (lu à la demande). Les décisions produit vont dans le backlog.

## Feuille de route
- Détail : `docs/product.md` et le cockpit (`docs/cockpit/index.html`).
- [x] M1 — Capture via Claude Code (E1) — cible 30 novembre 2026
- [x] M2 — App utilisable et en ligne (E2, E3) — cible 18 décembre 2026 (livré le 26 novembre)
- [ ] M3 — Partout, avec l'assistant et mes mails (E4 à E8) — cible 7 février 2027
