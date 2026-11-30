/**
 * Connects your Gmail account in read-only mode (US-8.2). Run: npm run mail:connect
 * 1. Opens the Google sign-in page in your browser (permission asked: gmail.readonly only).
 * 2. Google sends you back to a small local server on 127.0.0.1, which receives a one-time code.
 * 3. The code is swapped for tokens, saved in data/gmail-token.json (ignored by git).
 * Your password is typed on Google's page only: this script never sees it.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import {
  DEFAULT_GMAIL_TOKEN_FILE,
  buildAuthUrl,
  createFileTokenStore,
  createPkcePair,
  exchangeCode,
  readGoogleClient,
} from "../src/lib/mail/gmail-auth";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const TIMEOUT_MS = 5 * 60_000;

function openInBrowser(url: string): void {
  // Windows: rundll32 opens the default browser without going through cmd (no "&" escaping issues).
  const [command, args] =
    process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] :
    process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  execFile(command, args as string[], () => {
    /* If it fails, the link printed below still works. */
  });
}

async function main(): Promise<void> {
  const client = readGoogleClient(process.env);
  const tokenFile = process.env.GMAIL_TOKEN_FILE ?? DEFAULT_GMAIL_TOKEN_FILE;
  const { verifier, challenge } = createPkcePair();
  // A random "state" proves the answer comes from the sign-in we started.
  const state = randomBytes(16).toString("hex");

  const code = await new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const error = url.searchParams.get("error");
      const received = url.searchParams.get("code");
      if (!error && !received) {
        response.writeHead(404).end();
        return;
      }
      const ok = !error && url.searchParams.get("state") === state;
      response.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
      response.end(
        ok
          ? "<h1>Gmail connecté en lecture seule ✅</h1><p>Tu peux fermer cet onglet et revenir au terminal.</p>"
          : "<h1>Connexion annulée ❌</h1><p>Reviens au terminal.</p>",
      );
      server.close();
      clearTimeout(timer);
      if (ok && received) resolve({ code: received, redirectUri });
      else reject(new Error(`Connexion refusée ou invalide (${error ?? "state différent"}).`));
    });
    let redirectUri = "";
    const timer = setTimeout(() => {
      server.close();
      reject(new Error("Pas de réponse de Google après 5 minutes. Relance : npm run mail:connect"));
    }, TIMEOUT_MS);
    // Port 0: the system picks a free port. Google accepts any port on 127.0.0.1 for "Desktop app" clients.
    server.listen(0, "127.0.0.1", () => {
      redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const authUrl = buildAuthUrl({ clientId: client.clientId, redirectUri, codeChallenge: challenge, state });
      console.log("🔐 Ouvre ce lien si le navigateur ne s'ouvre pas tout seul :\n");
      console.log(authUrl + "\n");
      openInBrowser(authUrl);
    });
  });

  const token = await exchangeCode({ ...client, code: code.code, codeVerifier: verifier, redirectUri: code.redirectUri });
  await createFileTokenStore(tokenFile).save(token);
  console.log(`✅ Gmail connecté en lecture seule. Jeton enregistré dans ${tokenFile} (ignoré par git).`);
  console.log("   Essaie maintenant : npm run mail:list");
}

main().catch((error: unknown) => {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
