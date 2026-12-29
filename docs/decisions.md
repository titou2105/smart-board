# Décisions techniques — Smart Board

> Date — décision — pourquoi. Lu à la demande : contrairement au `CLAUDE.md`, ce fichier n'est pas relu à chaque message.

- 2026-11-13 — Nom : `smart-board`.
- 2026-11-13 — Web d'abord (Next.js), mobile ensuite. Logique métier isolée dans `src/core/` sans dépendance
  à React/Next. Pourquoi : la réutiliser telle quelle dans une app Expo.
- 2026-11-13 — Champs obligatoires d'une carte : titre, description, échéance (date `AAAA-MM-JJ`).
  Pourquoi : le minimum pour qu'une tâche soit actionnable.
- 2026-11-13 — Assistant derrière l'interface `TaskAssistant`, asynchrone même en mock ; `LLM_PROVIDER=claude`
  lève une erreur claire tant qu'il n'est pas implémenté. Pourquoi : gratuit d'abord, pas d'échec silencieux.
- 2026-11-13 — Même démarche produit que City Roulette : `docs/product.md` + `backlog.json` + cockpit HTML ;
  le cockpit affiche aussi la vision en HTML (`/vision`). Pourquoi : cohérence entre projets, rien à payer.
- 2026-11-13 — `@types/node` en v24 (et non 20 comme le modèle Next). Pourquoi : Vitest 5 l'exige, et Node 24 est installé.
- 2026-11-13 — Branche principale renommée `main`.
- 2026-11-13 — Saisie d'abord via Claude Code (`/tache`). Pourquoi : coût couvert par l'abonnement, valeur immédiate.
  Assistant dans l'app : Claude Code headless d'abord, API Claude ensuite (version en ligne et téléphone).
- 2026-11-13 — Pas de colonnes figées : une tâche, ce sont des données, les vues sont calculées. Vue liste par échéance
  provisoire ; atelier UI en M2 (aucune maquette ne convainc encore Thomas).
- 2026-11-13 — Modèle de données simple mais extensible : champs optionnels ajoutables sans casser l'existant, `schemaVersion`.
  Statuts : à faire / en cours / fait.
- 2026-11-13 — Accès depuis le téléphone → tâches dans Supabase (gratuit) à partir du M3, connexion par lien magique.
  Fichier local `data/tasks.json` d'ici là. Pourquoi : un fichier du PC n'est pas lisible depuis le téléphone.
- 2026-11-13 — Bilingue EN/FR dès le M1, inscrit dans la DoD.
- 2026-11-13 — Horizon 3 mois, 3 sessions/semaine. Long terme : intégrations (mails perso uniquement, agenda, partage), toujours avec validation.
- 2026-11-13 — `backlog.json` reste la source de vérité ; GitHub Issues générées par script (US-4.4).
- 2026-11-13 — Passage au format cockpit commun du harnais (skill `/cockpit`) : `product.md` ne garde que la vision,
  les questions tranchées et ouvertes deviennent des décisions dans `backlog.json`, le cockpit est un fichier HTML
  autonome. Ancien serveur `scripts/cockpit.ts` et dépendance `marked` supprimés. Pourquoi : un seul format pour
  tous les projets, rien écrit deux fois (le JSON avait déjà divergé de la vision).
- 2026-11-14 — Champ optionnel `category` (texte libre, ex. « perso », « pro ») ajouté au modèle. Pourquoi : Thomas
  classe spontanément ses tâches ainsi ; optionnel, il ne casse rien.
- 2026-11-14 — Fichier de tâches : `{ schemaVersion: 1, tasks: [...] }` ; les champs inconnus sont conservés à la
  validation. Pourquoi : ajouter des champs plus tard sans migration.
- 2026-11-15 — `/tache` : Claude fait la conversation, le code fait le mécanique (`addTasks` génère id, statut,
  dates et valide ; rien n'est ajouté si une tâche est incomplète). Pourquoi : pas d'écriture JSON à la main, fiable.
- 2026-11-15 — Deux listes de tâches assumées pour l'instant : `/tache` ne vaut que dans smart-board, le carnet du
  portefeuille garde ses tâches transverses (D18). À revoir quand Smart Board aura fait ses preuves.
- 2026-11-15 — i18n : next-intl, routes `[locale]` invisibles (`localePrefix: "never"`), langue du navigateur via
  `src/proxy.ts`, anglais par défaut (D19). Pourquoi : adresses inchangées et pages statiques, compatibles Cache Components.
- 2026-11-15 — « Cette semaine » = les 7 prochains jours (D20) ; tâches lues via `TaskRepository`, `DATA_PROVIDER`
  mock par défaut (D21). La liste est rendue à chaque requête (`connection()` + `Suspense`, Cache Components).
- 2026-11-16 — UI : direction A de l'atelier (liste par échéance en lignes, bilan de la semaine, filtre perso/pro,
  « En cours » plein, saisie à portée de pouce). Pas de vue secondaire pour l'instant. Accent indigo. Détails dans
  `docs/design.md` (D14). Pourquoi : correspond à l'usage réel (ajout sur téléphone, suivi de la semaine).
- 2026-11-19 — Démo hébergée sur Vercel (offre Hobby, gratuite), projet `smart-board` relié au dépôt GitHub :
  chaque push sur `main` redéploie la production, chaque branche a son aperçu. Aucune variable d'environnement
  (mock par défaut). L'app GitHub Vercel n'a accès qu'à ce dépôt. URL : https://smart-board-puce.vercel.app
- 2026-11-26 — Démo par visiteur (US-3.2) : tâches dans un cookie `httpOnly` compressé (deflate + base64url),
  plafonné à 25 tâches et environ 3,8 Ko, durée de vie 30 jours. Pas de bandeau de consentement : cookie propriétaire,
  sans pistage, strictement nécessaire au service demandé (comme un panier d'achat), donc exempté selon la CNIL ;
  une ligne l'explique sous la démo. Pourquoi un cookie plutôt que `localStorage` : l'affichage est fait côté serveur,
  les écrans ne changent pas. Liste d'exemple datée par rapport au jour de la visite, pour que la démo ne vieillisse pas.
- 2026-11-29 — Cockpit public (US-4.3) : GitHub Pages publie le dossier `docs/` de `main`
  (https://titou2105.github.io/smart-board/cockpit/). Pourquoi pas Vercel : la doc produit reste séparée de l'app,
  et le cockpit en ligne se met à jour tout seul à chaque fusion, sans copie à faire. `docs/.nojekyll` pour que
  GitHub serve les fichiers tels quels.
- 2026-11-30 — Gmail en lecture seule (US-8.2) : OAuth Google et API Gmail appelés avec `fetch`, sans le paquet
  `googleapis`. Pourquoi : trois appels HTTP ne justifient pas une dépendance de plus de 100 Mo, et chaque nouveau
  paquet oblige à réparer `package-lock.json` à la main (cf. US-2.4). Client OAuth de type « Application de bureau »
  avec retour sur `127.0.0.1` et PKCE ; jeton dans `data/gmail-token.json` (ignoré par git) derrière l'interface
  `GmailTokenStore`, pour passer à Supabase avec US-5.1. Tout jeton qui donne plus que `gmail.readonly` est refusé.
- 2026-12-01 — Tâches dans Supabase (US-5.1) : `DATA_PROVIDER=supabase`, table `tasks` appelée par l'API REST
  de Supabase avec `fetch`, sans le paquet `supabase-js`. Pourquoi : quatre appels HTTP, même raisonnement que
  Gmail (pas de dépendance ni de réparation de `package-lock.json`) ; à revoir avec la connexion (US-5.2).
  RLS activée sans règle, et seule la clé secrète (côté serveur) lit et écrit : sans connexion, aucune règle par
  utilisateur n'est possible. Le dépôt recharge toute la liste et réutilise `src/core/task-file.ts` (mêmes règles
  et mêmes ids que le fichier), puis n'écrit que la ligne changée. Les scripts de `/tache` passent par le même
  choix que l'app (`src/lib/tasks/storage.ts`) et n'écrivent jamais dans la démo. Le jeton Gmail reste dans
  `data/gmail-token.json` : le passer dans Supabase sera une US à part.
- 2026-12-04 — Connexion (US-5.2) : Supabase Auth par lien magique, appelé avec `fetch` (toujours sans `supabase-js`).
  Flux PKCE : le navigateur qui demande le lien garde le secret dans un cookie `httpOnly` d'une heure, enregistré
  seulement si le mail part (une demande refusée ne casse pas le lien déjà envoyé). Jetons d'accès et de
  rafraîchissement en cookies `httpOnly` (30 jours), prolongés par `src/proxy.ts`, qui renvoie aussi vers `/login`.
  L'app lit la base avec la clé publique et le jeton de l'utilisateur, sous règles RLS (`user_id = auth.uid()`,
  clé primaire `(user_id, id)`) ; la clé secrète ne sert plus qu'aux scripts de `/tache`, bornés à `SUPABASE_OWNER_ID`.
  Inscriptions fermées : les comptes se créent dans le tableau de bord. La connexion n'existe qu'avec
  `DATA_PROVIDER=supabase` : la démo (`mock`) et le fichier local restent sans compte. Pourquoi : sécurité portée
  par la base plutôt que par le code, et démo publique inchangée.
- 2026-12-06 — App connectée en ligne (US-5.3) : 2ᵉ projet Vercel (Hobby, gratuit) `smart-board-nq4f`, relié au même
  dépôt, à côté de la démo (https://smart-board-nq4f.vercel.app). Variables : `DATA_PROVIDER=supabase` (en **Production** seulement), `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`. Jamais la clé secrète (elle ne sert qu'aux scripts de `/tache`, en local). Les aperçus
  de branche de ce projet restent donc en mock. Web app installable (manifest + icônes générées par Next) plutôt
  qu'une app Expo : rien à publier sur un store, même code que le web. Pourquoi : gratuit, démo publique intacte,
  et la sécurité reste portée par la connexion et les règles RLS.
- 2026-12-06 — Assistant dans l'app (US-6.1) : `LLM_PROVIDER` accepte `none | mock | claude`. Sans valeur, c'est
  `mock`, sauf avec `DATA_PROVIDER=supabase` où c'est `none` : l'app connectée en ligne n'a pas d'assistant sans
  rien configurer sur Vercel (D25). Les questions du mock viennent de `messages/` et lui sont passées déjà traduites
  (`createMockAssistant(questions)`) : le contrat `TaskAssistant` ne change pas (D27). L'action `askAssistant` ne
  fait que préparer la carte ; l'enregistrement reste `createTask`, au clic sur « Enregistrer ». Une carte préparée
  par l'assistant garde l'origine « manual » : ajouter une origine « assistant » toucherait la table Supabase, à voir
  avec l'US-6.5. Pourquoi : gratuit, aucun risque sur les vraies tâches, et Claude Code se branchera au même endroit.
- 2026-12-12 — Claude Code dans l'app (US-6.5) : nouvelle valeur `LLM_PROVIDER=claude-code` (`claude` reste réservé à
  l'API, US-6.3). Le serveur lance `claude -p --output-format json --json-schema …` (modèle `haiku`, sans outils, sans
  réglages ni hooks, sans session gardée, depuis le dossier temporaire), la phrase passe par l'entrée standard. Claude ne
  renvoie que `title`, `description` et `dueDate` : `parseAssistantDraft` (`src/core/`) les vérifie (texte, date réelle,
  longueur) et les questions restent celles de `messages/` (D27). Refusé quand `VERCEL` est défini (app en ligne, D25).
  Une carte enregistrée après Claude Code a l'origine `claude-code` (« Assistant »), décidée par le serveur ; le mock
  reste `manual`. Pourquoi : gratuit (abonnement Claude Code), aucun secret à gérer, aucune migration Supabase.
- 2026-12-13 — Échecs de l'assistant (US-6.6) : une erreur typée `AssistantError` (`src/core/assistant.ts`) porte
  l'un de 4 cas, `absent` (programme introuvable), `timeout` (60 s), `invalid` (réponse illisible ou trop longue) et
  `auth` (connexion Claude Code expirée). Toute autre erreur donne `failed`. `askAssistant` renvoie seulement ce cas :
  le détail reste dans le journal du serveur, et l'écran montre le message de `messages/`. Le délai passe par notre
  propre minuteur, et non par l'option `timeout` de `spawn` : on sait alors pourquoi le programme a été arrêté. Le
  programme lancé est paramétrable (`createClaudeRunner`), donc les tests utilisent un faux programme Node, jamais
  Claude. Après un échec, « Continuer à la main » ouvre le formulaire avec la phrase en titre. Pourquoi : servira tel
  quel à l'API Claude (US-6.3), et l'utilisateur ne perd jamais sa phrase.
- 2026-12-14 — Repérage des tâches dans les mails (US-7.2) : une interface `MailTaskDetector` (`src/core/mail-detection.ts`)
  dit quels mails demandent une action ; `buildProposalsFromMails` vérifie sa réponse (mail connu, un seul par mail,
  textes coupés à 200 / 2000 caractères, date invalide retirée) et ne garde que titre, résumé, échéance et lien : jamais
  le contenu du mail. L'id d'une proposition est `mail-<id du mail>`, et le fichier garde les ids déjà acceptés ou rejetés
  (`handledIds`, 500 au plus) : un second relevé ne repropose rien. L'échéance devient facultative (vide si le mail n'en
  donne pas) : « Accepter » ouvre alors le formulaire. Claude Code lit les 20 mails en un seul appel (haiku, 2 min au
  plus, ~12 s mesurées, 11/11 mails fictifs repérés sans faux positif). Le détecteur fictif est la source des
  propositions de la démo. Pourquoi : un seul appel est plus rapide et moins coûteux qu'un appel par mail, et la
  vérification à la création évite qu'une proposition trop longue casse la boîte de réception.
- 2026-12-14 — Mails déjà analysés (US-7.3) : `data/proposals.json` garde aussi les ids des mails déjà lus par un relevé
  (`scannedMailIds`, 500 au plus), qu'ils aient donné une proposition ou non. Seuls les mails jamais analysés partent chez
  l'assistant ; s'il n'y en a aucun, l'assistant n'est pas appelé (1,2 s au lieu de 7 s mesurés). Les ids ne sont
  enregistrés qu'après une analyse réussie : en cas d'échec, le relevé suivant retente les mêmes mails. Une connexion
  Gmail absente, expirée (`invalid_grant`) ou refusée (401) lève une `MailAccessError` : l'écran dit de relancer
  `npm run mail:connect`. Pourquoi : `handledIds` ne couvrait que les mails qui avaient donné une proposition ; une
  newsletter était renvoyée à Claude à chaque relevé (plus lent, et risque d'une tâche inventée à une relecture).
- 2026-12-16 — La carte de l'assistant porte tout le contrat de l'US-6.2 : `AssistantTurn` renvoie `questions` (une par champ
  manquant, affichée sous le champ) et `deducedFields` (champs remplis par l'assistant, étiquetés « Déduit, à vérifier »
  tant qu'on ne les a pas modifiés) au lieu d'une seule `question`. L'« Échéance comprise » disparaît dès que la date est
  corrigée. Pourquoi : D26 regroupe les questions sur la carte ; un libellé resté sur l'ancienne date serait faux.
- 2026-12-16 — L'évaluation de l'assistant (US-6.4) note chaque champ à part : titre = mots-clés attendus (sans accents
  ni majuscules, alternatives séparées par « | »), description = mots-clés ou vide si la phrase n'a pas de détail, échéance
  = date exacte, lue depuis un jour de référence figé (mercredi 16/12/2026). Hors `npm run check` et de la CI. Pourquoi : un
  titre est du texte libre (l'égalité exacte serait trop sévère), « demain » n'a qu'une bonne réponse un jour donné, et
  `claude -p` ne tourne pas sur la CI.
- 2026-12-16 — Assistant sur l'API Claude (US-6.3) : SDK officiel `@anthropic-ai/sdk`, endpoint bêta pour les « fallbacks »
  (si Opus refuse une phrase, l'API la repasse sur un autre modèle). Modèle `ASSISTANT_MODEL`, Opus 5.5 par défaut (remplacé par Haiku 5.5 le 18/12 ; Haiku 5.5
  environ 40 fois moins cher, à départager avec `assistant:eval`). Réponse JSON imposée, effort « low », 2 000 tokens au plus,
  aucun nouvel essai automatique. Plafond `ASSISTANT_DAILY_LIMIT` (30/jour) compté avant l'appel : fonction Supabase
  `take_assistant_call` par compte en ligne (comptage et contrôle en une instruction), fichier `data/assistant-usage.json`
  sur le PC. En ligne, `claude` exige `DATA_PROVIDER=supabase` : jamais sur la démo publique. Clé exigée explicitement (pas de
  repli sur une connexion `ant auth login`). Pourquoi : borner la facture, garder la clé côté serveur, mesurer avant de choisir le modèle.
- 2026-12-18 — Modèle de l'assistant en ligne : **Haiku 5.5** par défaut (`DEFAULT_CLAUDE_MODEL`), au lieu d'Opus 5.5.
  Éval réelle sur les 20 phrases : Haiku 97 % et Opus 97 % (titre et échéance 100 %, description 90 % chacun ;
  Claude Code 98 %), pour 0,009 centime par carte contre 0,29. Pourquoi : qualité égale, coût environ 30 fois plus bas,
  et les questions de relance rattrapent une description vide. Repasser à Opus = `ASSISTANT_MODEL=claude-opus-5-5`.
- 2026-12-21 — Propositions dans Supabase (US-7.5, D32) : deux tables RLS, `proposals` (une ligne par proposition,
  `handled_at` rempli à l'acceptation ou au rejet au lieu d'effacer) et `scanned_mails`. L'ajout passe par
  `on_conflict` + `resolution=ignore-duplicates` : la base ignore les ids déjà présents (en attente ou traités) et ne
  renvoie que les nouveaux, qu'on compte. Le code d'appel REST (clés, jeton, erreurs) est partagé avec `tasks`
  (`createSupabaseRest`). Pourquoi : pas d'aller-retour « lire puis écrire » (deux relevés simultanés ne créent rien en
  double), et pas de liste `handledIds` à tronquer : une proposition traitée ne revient jamais.
- 2026-12-21 — Gmail en ligne (US-7.6) : le jeton Gmail est dans la table RLS `gmail_tokens` (une ligne par compte),
  lue et écrite par le serveur avec la session de l'utilisateur (cookie httpOnly), jamais envoyée au navigateur. La
  connexion se fait depuis l'app (`/api/gmail/connect` puis `/api/gmail/callback`, PKCE + `state` dans un cookie
  httpOnly de 10 minutes). Il faut un 2ᵉ identifiant Google de type « Application Web » (adresses de retour déclarées) ;
  celui de type « Application de bureau » reste pour `npm run mail:connect` en local. En ligne, « Relever mes mails »
  n'apparaît qu'avec `LLM_PROVIDER=claude` et `MAIL_PROVIDER=gmail`. Pourquoi : un client « bureau » ne renvoie que
  vers 127.0.0.1, et une table RLS réutilise le modèle des propositions (D32) sans clé secrète sur Vercel.
  Risque accepté : les jetons sont en clair dans la table ; qui a la clé secrète Supabase les lit tous. Ils ne donnent
  que la lecture des mails et se révoquent chez Google.
- 2026-12-23 — Relevé automatique (US-7.7) : Vercel **Schedules** (bêta, `vercel.json`) appelle `/api/cron/scan-mails` chaque
  jour à 6 h, heure de Paris ; les « Cron Jobs » de Vercel sont désormais l'ancien système. La route exige `CRON_SECRET` et ne
  fait rien sur la démo, qui déploie le même dépôt. Personne n'étant connecté, elle passe par la clé secrète Supabase,
  limitée par le code à `SUPABASE_OWNER_ID` : cela **révise** la note US-7.6 (« sans clé secrète sur Vercel »). L'appel payant
  est compté par `take_assistant_call_for`, réservée à cette clé, dans le même plafond. Quand Google refuse la connexion, la
  route efface le jeton mort : son absence suffit à afficher « Gmail n'est pas connecté », sans colonne de plus.
  Pourquoi : un jeton de session expire et ne peut pas servir la nuit. Risque accepté : cette clé contourne les règles RLS ;
  elle reste côté serveur, en Production, sur le seul projet de l'app, et se remplace dans Supabase en cas de doute.
- 2026-12-25 — Description facultative (US-19.6, D36) : une description absente vaut `""` partout (fichier, cookie, Supabase), jamais
  `null` ; le format et `schemaVersion` ne changent pas. `REQUIRED_FIELDS` (titre, échéance) dit ce qu'on exige et ce que
  l'assistant demande, `CARD_FIELDS` ce qu'il peut remplir. La migration 007 passe **avant** la mise en ligne : elle ne fait
  qu'assouplir une règle, donc l'ancienne version continue de marcher **tant qu'aucune description vide n'est enregistrée** ;
  l'ordre inverse ferait refuser par Supabase une tâche acceptée par l'app. En cas de retour à une version précédente dans
  Vercel, remplir d'abord les descriptions vides : l'ancien code refuse toute la liste s'il en trouve une. Pourquoi : aucune tâche à convertir, un seul cas à gérer dans les écrans.
- 2026-12-27 — Dates de l'assistant fictif (US-19.4) : des expressions régulières dans `src/lib/assistant/date-phrase.ts`, sans
  bibliothèque ; seul le mock s'en sert, les vrais assistants laissent Claude lire la phrase. « Vendredi prochain » / « next Friday » =
  le premier vendredi à venir, comme dans le jeu d'évaluation. `12/05` se lit jour/mois. Dans le doute (« chaque lundi », « samedi ou
  dimanche », « du 21 au 24 », date passée depuis moins de 60 jours), aucune date : l'app pose la question. Pourquoi : une date fausse est pire qu'une question.
- 2026-12-27 — Page introuvable (US-17.2) : la route attrape-tout `[locale]/[...rest]` affiche elle-même le message, sans
  `notFound()`. Pourquoi : avec `cacheComponents`, `notFound()` envoie un document vide que le navigateur remplit ensuite, et
  l'écran restait blanc environ 6 secondes. Contrepartie : le code HTTP est 200 et non 404 ; `noindex` écarte ces adresses des moteurs.
- 2026-12-28 — Dernier relevé (US-17.3) : table `mail_scans` (migration 008), une ligne par compte, remplacée à chaque relevé
  automatique réussi : une date et des nombres. L'utilisateur la lit, seule la clé secrète l'écrit. Un échec
  d'enregistrement ou une table absente va dans les logs, sans gêner le relevé ni la boîte. Pourquoi : pas d'historique à
  garder (Vercel l'a), et un relevé réussi ne doit pas passer pour raté à cause de son compte rendu.
- 2026-12-29 — Acceptation sans doublon (US-17.1) : l'identifiant de la tâche vient de la proposition (`t-mail-…`), et
  `addOnce` renvoie la tâche déjà là au lieu d'en créer une autre. Dans Supabase, la clé primaire (`user_id`, `id`) tranche
  entre deux onglets simultanés. La tâche existante n'est jamais modifiée par une seconde acceptation, même avec d'autres
  valeurs. Pourquoi : pas de transaction ni de migration, et chaque étape peut être rejouée sans risque.
