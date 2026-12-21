import type { MailReader } from "@/core/mail";
import { createGmailMailReader } from "./gmail";
import {
  DEFAULT_GMAIL_TOKEN_FILE,
  createFileTokenStore,
  getAccessToken,
  readGoogleClient,
  type GmailTokenStore,
} from "./gmail-auth";
import { createMockMailReader } from "./mock";

/** The environment variables this module reads (a parameter, so tests can pass their own). */
type MailEnv = { MAIL_PROVIDER?: string; DATA_PROVIDER?: string; [name: string]: string | undefined };

/**
 * Picks where emails are read from with MAIL_PROVIDER (mock by default).
 * The online demo (DATA_PROVIDER=mock, same rule as isDemoMode in lib/tasks) always uses the
 * sample emails: a public site must never read a real mailbox. Server-side only.
 */
export function getMailReader(env: MailEnv = process.env, tokenStore?: GmailTokenStore): MailReader {
  const isDemo = (env.DATA_PROVIDER ?? "mock") === "mock";
  const provider = isDemo ? "mock" : (env.MAIL_PROVIDER ?? "mock");
  switch (provider) {
    case "mock":
      return createMockMailReader();
    case "gmail": {
      // A clear error (missing keys) beats a silent fallback to the sample emails.
      const client = readGoogleClient(env);
      // The app passes its own store (Supabase online, US-7.6); the scripts use the local file.
      const store = tokenStore ?? createFileTokenStore(env.GMAIL_TOKEN_FILE ?? DEFAULT_GMAIL_TOKEN_FILE);
      return createGmailMailReader(() => getAccessToken(client, store));
    }
    case "yahoo":
      throw new Error("MAIL_PROVIDER=yahoo n'est pas encore implémenté (voir US-8.4). Utilise MAIL_PROVIDER=mock.");
    default:
      throw new Error(`MAIL_PROVIDER inconnu : "${provider}". Valeurs possibles : mock, gmail, yahoo.`);
  }
}
