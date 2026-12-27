# L'assistant sur l'API Claude (US-6.3)

`LLM_PROVIDER=claude` : l'assistant de « Ajouter une tâche » appelle l'API Claude depuis le serveur.
C'est le seul assistant qui marche dans l'app en ligne. Il est **payant à chaque carte**.

## Ce que ça coûte
| Modèle (`ASSISTANT_MODEL`) | Par carte (estimé) | 10 cartes/jour |
|---|---|---|
| `claude-haiku-5-5` (par défaut) | 0,009 centime (mesuré) | ≈ 0,03 $/mois |
| `claude-opus-5-5` | 0,29 centime (mesuré) | ≈ 0,90 $/mois |

Mesure du 18/12/2026 sur les 20 phrases de l'éval : 97 % de champs justes pour les deux (Claude Code : 98 %).

`npm run assistant:eval -- --provider claude` mesure le vrai coût et la qualité sur 20 phrases (quelques centimes).
Pour Opus : `$env:ASSISTANT_MODEL="claude-opus-5-5"; npm run assistant:eval -- --provider claude` (PowerShell).

## Le relevé des mails (US-7.4)
Avec `LLM_PROVIDER=claude`, « Chercher dans mes mails » passe aussi par l'API : **un seul appel par relevé**, pour tous les
mails pas encore analysés (20 au plus). Il compte pour 1 dans le plafond du jour (`ASSISTANT_DAILY_LIMIT`), comme une carte.

Mesure du 21/12/2026 sur les 20 mails fictifs (`npm run detection:eval -- --provider claude`) : 20/20 mails bien
classés, **0,12 centime par relevé** avec Haiku 5.5 (3 600 tokens en entrée, 1 700 en sortie). Un relevé par jour ≈ 0,04 $/mois.
Le relevé automatique (US-7.7) fait un appel par jour au plus, et aucun s'il n'y a pas de nouveau mail non lu. Il compte dans
le même plafond, avec sa propre fonction Supabase (`006-daily-scan.sql`) puisque personne n'est connecté.

## Les garde-fous
1. **Crédits prépayés, sans recharge automatique** (console Anthropic → Billing) : crédit épuisé = l'API refuse, rien n'est débité de plus.
2. **Limite de dépense mensuelle** (console → Settings → Limits).
3. **Plafond dans l'app** : `ASSISTANT_DAILY_LIMIT` cartes par jour (30 par défaut ; par compte en ligne, dans Supabase ;
   dans `data/assistant-usage.json` sur le PC). Au-delà, l'app le dit et on continue à la main.
4. **Jamais sur la démo publique** : en ligne, `claude` exige `DATA_PROVIDER=supabase` (comptes connectés). Une réponse
   coûte au plus 2 000 tokens (moins de 1 centime avec Haiku 5.5, environ 4 avec Opus 5.5). Avec Opus seulement, si le
   modèle refuse une phrase, l'API la repasse sur un autre modèle (« fallback »), facturé à son propre prix : cas rare.

La clé `ANTHROPIC_API_KEY` n'est lue que par le serveur, au moment de l'appel. Jamais de préfixe `NEXT_PUBLIC_`.

## Mise en place
1. Compte sur https://console.anthropic.com (distinct de claude.ai), crédits prépayés, limite de dépense.
2. **API Keys** → **Create Key** → copie la clé (`sk-ant-…`).
3. Sur le PC, dans `.env.local` : `ANTHROPIC_API_KEY=<la clé>` et `LLM_PROVIDER=claude`.
4. Supabase → **SQL Editor** → **New query** : colle `supabase/migrations/003-assistant-usage.sql`, puis **Run**
   (le compteur du plafond).
5. Vercel → projet `smart-board-nq4f` → **Settings** → **Environment Variables**, en **Production** seulement :
   `ANTHROPIC_API_KEY` et `LLM_PROVIDER=claude`. Puis **Deployments** → **Redeploy**.
   **Jamais** ces variables sur le projet de la démo (`smart-board`).

## Si ça ne marche pas
- « La clé de l'API Claude est absente ou refusée » : la clé manque, est mal copiée ou a été supprimée.
- « L'assistant n'a pas pu préparer la tâche » : regarde le log du serveur (Vercel → Logs). `credit balance is too low` = plus de crédit.
- « Compteur de l'assistant illisible » dans le log : l'étape 4 n'a pas été faite.
