# Mettre ses tâches dans Supabase (US-5.1)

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

## 3. Copier l'adresse et la clé secrète dans `.env.local`
1. **Project Settings** → **Data API** (ou le bouton **Connect**) : copie l'**URL** du projet (`https://….supabase.co`).
2. **Project Settings** → **API Keys** : copie une **secret key** (`sb_secret_…`, crée-la si besoin).
   N'utilise pas la *publishable key* (`sb_publishable_…`) : elle ne voit aucune tâche, c'est voulu.
3. Ouvre `.env.local` et ajoute (ou modifie) :
   ```
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SECRET_KEY=sb_secret_xxxx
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

## Bon à savoir
- **Mise en pause** : sur l'offre gratuite, un projet inutilisé pendant 7 jours est mis en pause. L'app affiche
  alors « Impossible de joindre Supabase ». Va sur le tableau de bord et clique sur **Restore project**.
- **Sécurité** : la table refuse toute lecture sans la clé secrète (RLS sans règle). La connexion avec ton compte
  et les règles par utilisateur arrivent avec l'US-5.2.
- **La démo en ligne** reste sur les tâches fictives (`DATA_PROVIDER=mock`) : Vercel n'a pas besoin de ces clés.
  **Ne mets pas `DATA_PROVIDER=supabase` sur Vercel avant l'US-5.2** : sans connexion, n'importe quel visiteur
  pourrait lire et modifier tes tâches (le serveur utilise la clé secrète pour tout le monde).
