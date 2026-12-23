# Connecter Gmail en lecture seule (US-8.2)

Tout se fait **en local**, jamais sur la démo publique (qui lit toujours les mails fictifs).
Gratuit : l'app Google reste en mode « Testing », avec ton compte comme seul testeur.
Contrepartie : Google coupe la connexion au bout de **7 jours**. Il suffit alors de relancer `npm run mail:connect`.

## 1. Créer les identifiants Google (une seule fois)

1. Va sur https://console.cloud.google.com/ et crée un projet (ex. « smart-board »).
2. **API et services → Bibliothèque** : cherche « Gmail API » et clique sur **Activer**.
3. **API et services → Écran de consentement OAuth** (ou « Google Auth Platform ») :
   - type d'utilisateur : **Externe** ;
   - nom de l'app, e-mail d'assistance et e-mail du développeur : le tien ;
   - **Accès aux données** : ajoute le champ d'application `https://www.googleapis.com/auth/gmail.readonly`, et lui seul ;
   - **Audience** : laisse l'app en **Test** et ajoute ton adresse Gmail dans les **utilisateurs test**.
4. **Clients** (ou **Identifiants → Créer des identifiants → ID client OAuth**) :
   - type d'application : **Application de bureau** ;
   - copie l'**ID client** et le **code secret du client**.

## 2. Les mettre dans `.env.local`

```
DATA_PROVIDER=file
MAIL_PROVIDER=gmail
GOOGLE_CLIENT_ID=<ton ID client>
GOOGLE_CLIENT_SECRET=<ton code secret>
```

`.env.local` est ignoré par git : ces valeurs ne quittent pas ta machine.

## 3. Se connecter, puis lister ses mails

```
npm run mail:connect
npm run mail:list
```

`mail:connect` ouvre la page de connexion Google dans ton navigateur. Google affiche « Google n'a pas validé
cette application » : c'est normal en mode Test, clique sur **Continuer**. Le jeton est enregistré dans
`data/gmail-token.json` (ignoré par git). L'app ne voit jamais ton mot de passe.

## Relever ses mails dans l'app (US-7.3)

Avec `DATA_PROVIDER=file` (ou `supabase`), `MAIL_PROVIDER=gmail` et `LLM_PROVIDER=claude-code`, le bouton
« Relever mes mails » de la boîte de réception lit tes 20 derniers mails et y dépose les tâches repérées.
Un mail déjà analysé n'est jamais renvoyé à Claude (`scannedMailIds` dans `data/proposals.json`) ;
pour tout faire relire, supprime la ligne `scannedMailIds` de ce fichier.
Si la connexion a expiré, l'écran le dit : relance `npm run mail:connect`, puis réessaie.

## Relever ses mails depuis l'app en ligne (US-7.6)

En ligne, pas de terminal : on connecte Gmail depuis l'app, et le jeton est gardé dans Supabase (table `gmail_tokens`,
une ligne par compte, lue seulement par le serveur). Il ne passe jamais par le navigateur.

1. **Un 2ᵉ identifiant Google, de type « Application Web »** (l'identifiant « bureau » ne renvoie que vers ton PC) :
   console Google Cloud → **Clients** → **Créer un client** → type **Application Web** → **URI de redirection autorisés** :
   - `https://smart-board-nq4f.vercel.app/api/gmail/callback`
   - `http://localhost:3000/api/gmail/callback` (pour essayer en local)
2. **Supabase** : lance [`supabase/migrations/005-gmail-tokens.sql`](../supabase/migrations/005-gmail-tokens.sql) (voir docs/supabase.md).
3. **Vercel** (projet de l'app, environnement **Production**) : `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` du client Web,
   `MAIL_PROVIDER=gmail`, `LLM_PROVIDER=claude` et `ANTHROPIC_API_KEY` (payant, voir docs/claude-api.md), puis redéploie.
4. Dans l'app : **Connecter Gmail** (à côté de « Relever mes mails »), accepte sur la page Google, puis **Relever mes mails**.

Le bouton n'apparaît en ligne qu'avec `LLM_PROVIDER=claude` et `MAIL_PROVIDER=gmail`, jamais sur la démo.
Tous les 7 jours (mode Test), Google coupe la connexion : le relevé le dit, clique sur **Reconnecter Gmail**.
Pour couper l'accès en ligne : https://myaccount.google.com/permissions.
Avec `DATA_PROVIDER=supabase`, l'app lit le jeton dans Supabase, même en local : `npm run mail:connect` et
`npm run mail:disconnect` ne touchent que `data/gmail-token.json` (mode `file`).

## Couper l'accès (US-8.3)

```
npm run mail:disconnect
```

La commande demande à Google de **révoquer** l'accès de Smart Board à ta boîte, puis **supprime** `data/gmail-token.json`.
Ensuite, `npm run mail:list` répond « Gmail n'est pas connecté », et Smart Board n'apparaît plus sur
https://myaccount.google.com/permissions. Pour te reconnecter : `npm run mail:connect`.

- **Connexion déjà expirée** (les 7 jours du mode Test) ou retirée sur la page Google : la commande supprime quand même le jeton local.
- **Google injoignable** (pas de réseau) : rien n'est supprimé, pour pouvoir réessayer. Relance la commande plus tard.
- **Pas connecté** : la commande le dit et ne fait rien.

Tu peux aussi retirer l'accès à la main sur https://myaccount.google.com/permissions, puis supprimer `data/gmail-token.json`.
