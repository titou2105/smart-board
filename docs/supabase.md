# Mettre ses tâches dans Supabase (US-5.1) et s'y connecter (US-5.2)

Supabase est une base de données en ligne (Postgres) avec une offre gratuite. Une fois branchée, l'app
et `/tache` lisent et écrivent tes tâches dans Supabase au lieu de `data/tasks.json`.

> Ces étapes, c'est **toi** qui les fais : elles créent un compte et une clé secrète.
> Compte 10 minutes. Aucune carte bancaire n'est demandée pour l'offre gratuite.

## 1. Créer le projet
1. Va sur <https://supabase.com/dashboard> et connecte-toi (avec GitHub, c'est le plus simple).
2. **New project** : nom `smart-board`, un mot de passe de base de données (garde-le dans ton gestionnaire de
   mots de passe, l'app n'en a pas besoin), région **Europe** (ex. Paris), offre **Free**.
3. Attends une à deux minutes que le projet soit prêt.

## 2. Créer la table
1. Menu de gauche : **SQL Editor** → **New query**.
2. Colle tout le contenu de [`supabase/schema.sql`](../supabase/schema.sql), puis **Run**.
3. Vérifie dans **Table Editor** : la table `tasks` existe, vide, avec le badge « RLS enabled ».

> Projet créé avec l'ancien schéma (US-5.1, sans colonne `user_id`) ? Fais d'abord l'étape 6 (ton compte),
> puis lance [`supabase/migrations/002-owner.sql`](../supabase/migrations/002-owner.sql) en remplaçant l'UUID.

Lance ensuite, de la même façon, les autres fichiers de `supabase/migrations/` (on peut les relancer sans risque) :
- [`003-assistant-usage.sql`](../supabase/migrations/003-assistant-usage.sql) : le plafond quotidien de l'assistant payant (US-6.3) ;
- [`004-proposals.sql`](../supabase/migrations/004-proposals.sql) : les tâches proposées depuis tes mails et les mails
  déjà analysés (US-7.5). Vérifie dans **Table Editor** : `proposals` et `scanned_mails` existent, avec « RLS enabled » ;
- [`005-gmail-tokens.sql`](../supabase/migrations/005-gmail-tokens.sql) : ta connexion Gmail, pour relever tes mails
  depuis l'app en ligne (US-7.6). Vérifie : `gmail_tokens` existe, avec « RLS enabled » ;
- [`006-daily-scan.sql`](../supabase/migrations/006-daily-scan.sql) : une fonction qui compte l'appel payant du relevé
  automatique (US-7.7). Aucune table ne change ;
- [`007-optional-description.sql`](../supabase/migrations/007-optional-description.sql) : la description devient facultative
  (US-19.6). Aucune tâche ne change. Vérifie : le résultat affiche une seule ligne, `proposals_description_check` ;
- [`008-mail-scans.sql`](../supabase/migrations/008-mail-scans.sql) : la date et les nombres du dernier relevé automatique
  réussi (US-17.3). Vérifie : le résultat affiche une seule ligne, `mail_scans` et `true`.

## 3. Copier l'adresse et les clés dans `.env.local`
1. **Project Settings** → **Data API** (ou le bouton **Connect**) : copie l'**URL** du projet (`https://….supabase.co`).
2. **Project Settings** → **API Keys** : copie la **publishable key** (`sb_publishable_…`), utilisée par l'app
   pour la connexion, et une **secret key** (`sb_secret_…`, crée-la si besoin), utilisée par les scripts de `/tache`
   et par le relevé automatique (US-7.7).
3. Ouvre `.env.local` et ajoute (ou modifie) :
   ```
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
   SUPABASE_SECRET_KEY=sb_secret_xxxx
   SUPABASE_OWNER_ID=   (rempli à l'étape 6)
   ```
   La clé secrète donne tous les droits sur la base : jamais de préfixe `NEXT_PUBLIC_`, jamais dans git,
   jamais dans un message.

## 4. Importer tes tâches actuelles (une seule fois)
```powershell
npm run tasks:import
```
Le script copie les tâches de `data/tasks.json` dans Supabase. Le relancer ne crée pas de doublon.
Ton fichier local ne bouge pas : garde-le comme sauvegarde.

## 5. Basculer l'app et `/tache` sur Supabase
Dans `.env.local`, remplace `DATA_PROVIDER=file` par :
```
DATA_PROVIDER=supabase
```
Puis relance `npm run dev`. Pour revenir en arrière, remets `DATA_PROVIDER=file`.

Pour vérifier ce que voient les scripts :
```powershell
npm run --silent tasks:list
```

## 6. Créer ton compte et fermer les inscriptions (US-5.2)
Avec `DATA_PROVIDER=supabase`, l'app demande de se connecter par **lien magique** (un lien reçu par mail, sans
mot de passe). Chaque compte ne voit que ses tâches : la base le vérifie elle-même (règles RLS).
1. **Authentication** → **Users** → **Add user** → **Create new user** : ton e-mail, coche **Auto Confirm User**.
2. Copie l'**UID** du compte créé et colle-le dans `.env.local` : `SUPABASE_OWNER_ID=<l'UID>`.
   Les scripts de `/tache` (clé secrète) n'écrivent que dans les tâches de ce compte.
3. **Authentication** → **Sign In / Providers** : décoche **Allow new users to sign up**. Seuls les comptes que
   tu crées toi-même peuvent se connecter ; une adresse inconnue reçoit la même réponse, sans mail.
4. **Authentication** → **URL Configuration** → **Redirect URLs** : ajoute `http://localhost:3000/**`
   (et plus tard l'adresse en ligne). Le lien du mail ne peut revenir que vers ces adresses.

Pour te connecter : ouvre l'app, saisis ton e-mail, clique **une seule fois** sur **Recevoir le lien**, puis ouvre
le lien **dans le même navigateur**. Ce navigateur garde un secret (PKCE) sans lequel le lien ne marche pas ;
une nouvelle demande remplace ce secret et rend le lien précédent inutilisable. La session dure 30 jours sans visite.

## Bon à savoir
- **Mise en pause** : sur l'offre gratuite, un projet inutilisé pendant 7 jours est mis en pause. L'app affiche
  alors « Impossible de joindre Supabase ». Va sur le tableau de bord et clique sur **Restore project**.
- **Sécurité** : sans compte, la table refuse tout (erreur 401). Connecté, chacun ne lit et n'écrit que ses lignes
  (`user_id = auth.uid()`). Les jetons de session sont dans des cookies `httpOnly`, invisibles pour les scripts de la page.
- **Mails limités** : le service de mail gratuit de Supabase envoie environ **2 mails par heure**. Si l'app affiche
  « trop de demandes », attends au lieu de redemander ; le lien déjà reçu reste valable une heure.
- **La démo en ligne** reste sur les tâches fictives (`DATA_PROVIDER=mock`) : son projet Vercel n'a aucune clé.
  Sans compte, elle reste ouverte à tous.

## L'app connectée en ligne (US-5.3)
Un 2ᵉ projet Vercel, `smart-board-nq4f` (https://smart-board-nq4f.vercel.app), déploie le même dépôt avec tes vraies tâches. Pour le recréer :
1. https://vercel.com/new → importe le dépôt `smart-board` → **Project Name** : `smart-board-app` (Vercel peut en choisir un autre s'il est pris).
2. **Environment Variables** :
   `DATA_PROVIDER=supabase` (Production seulement : sans elle, les aperçus restent en mock), `SUPABASE_URL` et
   `SUPABASE_PUBLISHABLE_KEY` (mêmes valeurs que `.env.local`).
   `SUPABASE_SECRET_KEY` et `SUPABASE_OWNER_ID` : seulement pour le relevé automatique des mails (US-7.7, voir
   `docs/gmail.md`), en Production, type **Sensitive**. **Jamais** sur le projet de la démo.
   Sans `LLM_PROVIDER`, l'app n'a pas d'assistant (« Ajouter une tâche » ouvre directement le formulaire).
   Pour l'assistant payant : `LLM_PROVIDER=claude` et `ANTHROPIC_API_KEY`, voir `docs/claude-api.md` (US-6.3).
3. Supabase → **Authentication** → **URL Configuration** → **Redirect URLs** : ajoute `https://<adresse du projet>/**`.

Sur le téléphone : ouvre l'adresse, connecte-toi (lien magique ouvert **dans le même navigateur**), puis
« Ajouter à l'écran d'accueil » (Safari : bouton Partager ; Chrome : menu ⋮ → Installer l'application).
Sur Android, l'app installée partage les cookies de Chrome : la connexion suit. Sur iPhone, l'app installée a ses
propres cookies et le lien du mail s'ouvre dans Safari : la connexion n'y suit pas. Utilise alors Safari, ou il faudra
une connexion par code à 6 chiffres (non prévue pour l'instant).
