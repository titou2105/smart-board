/**
 * Disconnects your Gmail account (US-8.3). Run: npm run mail:disconnect
 * 1. Asks Google to revoke Smart Board's access to your mailbox.
 * 2. Deletes the stored token (data/gmail-token.json).
 * Afterwards, npm run mail:connect connects it again.
 */
import { existsSync } from "node:fs";
import { DEFAULT_GMAIL_TOKEN_FILE, createFileTokenStore, disconnectGmail } from "../src/lib/mail/gmail-auth";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const MESSAGES = {
  revoked: "✅ Gmail déconnecté : Google a révoqué l'accès et le jeton local est supprimé.",
  "already-revoked": "✅ Gmail déconnecté : l'accès était déjà révoqué ou expiré côté Google ; le jeton local est supprimé.",
  "not-connected": "ℹ️  Gmail n'était pas connecté : aucun jeton stocké, rien à révoquer.",
} as const;

async function main(): Promise<void> {
  const tokenFile = process.env.GMAIL_TOKEN_FILE ?? DEFAULT_GMAIL_TOKEN_FILE;
  const result = await disconnectGmail(createFileTokenStore(tokenFile));
  console.log(MESSAGES[result]);
  if (result !== "not-connected") {
    console.log("   Vérifie si tu veux : https://myaccount.google.com/permissions (Smart Board n'y apparaît plus).");
  }
}

main().catch((error: unknown) => {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
