import { readAccessToken } from "@/lib/auth";
import type { MailScanLog } from "@/core/mail-scan";
import { readSupabaseUserConfig } from "@/lib/tasks/supabase-table";
import { DEFAULT_GMAIL_TOKEN_FILE, createFileTokenStore, type GmailTokenStore } from "./gmail-auth";
import { createSupabaseScanLog } from "./supabase-scan-log";
import { createSupabaseTokenStore } from "./supabase-token-store";

type Env = Record<string, string | undefined>;

/**
 * Where the app keeps the Gmail connection, with DATA_PROVIDER (US-7.6):
 * - supabase: the signed-in user's row in Supabase, so the online app can read the emails;
 * - otherwise: the local file written by npm run mail:connect.
 * Server-side only (reads the session cookie). The scripts use the file store directly.
 */
export function getGmailTokenStore(env: Env = process.env): GmailTokenStore {
  if (env.DATA_PROVIDER === "supabase") return createSupabaseTokenStore(readSupabaseUserConfig(env, readAccessToken));
  return createFileTokenStore(env.GMAIL_TOKEN_FILE ?? DEFAULT_GMAIL_TOKEN_FILE);
}

/**
 * True when Gmail can be connected from the app itself (US-7.6): real online tasks (an account to keep the token)
 * and MAIL_PROVIDER=gmail. On the computer with the local file, npm run mail:connect does it.
 */
export function canConnectGmailInApp(env: Env = process.env): boolean {
  return env.DATA_PROVIDER === "supabase" && env.MAIL_PROVIDER === "gmail";
}

/** The signed-in user's last daily scan (US-17.3). Real online tasks only: the scan does not run elsewhere. */
export function getMailScanLog(env: Env = process.env): MailScanLog {
  return createSupabaseScanLog(readSupabaseUserConfig(env, readAccessToken));
}
