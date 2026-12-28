import { createHash, timingSafeEqual } from "node:crypto";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import { MailAccessError, type MailReader } from "@/core/mail";
import type { MailTaskDetector } from "@/core/mail-detection";
import { scanMailbox, type MailScanLog, type MailScanReport } from "@/core/mail-scan";
import type { ProposalRepository } from "@/core/proposal";
import { createSupabaseUsageCounter } from "@/lib/assistant/usage";
import { getMailTaskDetector, isMailScanAvailable } from "@/lib/detection";
import { createSupabaseProposalRepository } from "@/lib/proposals/supabase-repository";
import { readSupabaseConfig } from "@/lib/tasks/supabase-table";
import type { GmailTokenStore } from "./gmail-auth";
import { getMailReader } from "./index";
import { createSupabaseScanLog } from "./supabase-scan-log";
import { createSupabaseTokenStore } from "./supabase-token-store";

/**
 * The daily scan (US-7.7), started by Vercel (vercel.json) with nobody signed in. It therefore reaches Supabase
 * with the secret key, pinned to one account (SUPABASE_OWNER_ID), unlike the rest of the app. Server-side only.
 */

type Env = Record<string, string | undefined>;

/** Vercel refuses shorter secrets; so do we, in case of a half-typed value. */
const MIN_SECRET_LENGTH = 16;

/**
 * True when the request carries CRON_SECRET, which Vercel sends as "Authorization: Bearer …".
 * No secret set: everything is refused, so a forgotten variable never opens the route to the public.
 */
export function isCronRequest(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < MIN_SECRET_LENGTH || !authorization) return false;
  // Compared through fingerprints of equal length, in constant time: the answer's delay reveals nothing.
  const fingerprint = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(fingerprint(authorization), fingerprint(`Bearer ${secret}`));
}

export type DailyScanResult = ({ status: "done" } & MailScanReport) | { status: "unavailable" | "mailDisconnected" };

export interface DailyScanParts {
  reader: MailReader;
  proposals: ProposalRepository;
  detector: MailTaskDetector;
  tokenStore: GmailTokenStore;
  scanLog: MailScanLog;
}

/**
 * Makes the scan ask Google for a new access key each day instead of trusting the saved one. A dead connection is then
 * reported by Google itself ("invalid_grant"), not guessed from a passing refusal of an old key.
 */
export function withFreshAccess(store: GmailTokenStore): GmailTokenStore {
  return {
    ...store,
    load: async () => {
      const token = await store.load();
      return token && { ...token, expiresAt: 0 };
    },
  };
}

/** The real parts, all with the owner's access. Throws a clear error when a variable is missing. */
function ownerParts(env: Env, now: Date): DailyScanParts {
  const config = readSupabaseConfig(env);
  const tokenStore = createSupabaseTokenStore(config);
  return {
    reader: getMailReader(env, withFreshAccess(tokenStore)),
    proposals: createSupabaseProposalRepository(config),
    // The locale only matters to the sample detector (local tests).
    detector: getMailTaskDetector(todayIn(APP_TIME_ZONE, now), "fr", env, createSupabaseUsageCounter(config)),
    tokenStore,
    scanLog: createSupabaseScanLog(config),
  };
}

export async function runDailyScan(
  env: Env = process.env,
  now: Date = new Date(),
  buildParts: (env: Env, now: Date) => DailyScanParts = ownerParts,
): Promise<DailyScanResult> {
  // Online accounts only: never the demo, nor the local file.
  if (env.DATA_PROVIDER !== "supabase" || !isMailScanAvailable(env)) return { status: "unavailable" };
  const { tokenStore, scanLog, ...parts } = buildParts(env, now);
  const before = await tokenStore.load();
  try {
    const report = await scanMailbox({ ...parts, now, unreadOnly: true });
    await rememberScan(scanLog, report, now);
    return { status: "done", ...report };
  } catch (error) {
    if (!(error instanceof MailAccessError)) throw error;
    // Google cut the connection (7 days in Testing): forget the dead token, so the app shows it at the next visit.
    // Unless the user reconnected during the scan: that new token is alive, keep it.
    const current = await tokenStore.load();
    if (current?.refreshToken === before?.refreshToken) await tokenStore.clear();
    return { status: "mailDisconnected" };
  }
}

/** Saves the date and the numbers shown in the inbox (US-17.3). The scan itself worked: a failure here only goes to the logs. */
async function rememberScan(scanLog: MailScanLog, report: MailScanReport, now: Date): Promise<void> {
  try {
    await scanLog.save({ scannedAt: now.toISOString(), ...report });
  } catch (error) {
    console.error("[daily scan] result not saved:", error instanceof Error ? error.message : error);
  }
}
