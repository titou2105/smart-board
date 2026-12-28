import type { LastMailScan, MailScanLog } from "@/core/mail-scan";
import { createSupabaseRest, type SupabaseConfig } from "@/lib/tasks/supabase-table";

/**
 * The last successful daily scan kept in Supabase (US-17.3), one row per account
 * (supabase/migrations/008-mail-scans.sql). The app reads it with the user's session; only the daily scan
 * writes it, with the secret key: the security rules refuse any other writer.
 */

/** A row as stored in Postgres (snake_case columns). */
interface ScanRow {
  scanned_at: string;
  read_count: number;
  analysed_count: number;
  proposed_count: number;
}

export function createSupabaseScanLog(config: SupabaseConfig, fetchFn: typeof fetch = fetch): MailScanLog {
  const { call, ownerFilter } = createSupabaseRest(config, "mail_scans", fetchFn);
  const { access } = config;

  return {
    async load() {
      const response = await call(`?select=scanned_at,read_count,analysed_count,proposed_count${ownerFilter}`);
      const [row] = (await response.json()) as ScanRow[];
      if (!row) return null;
      return {
        // Postgres answers "2026-12-28T05:03:00+00:00": back to the app's format ("…Z").
        scannedAt: new Date(row.scanned_at).toISOString(),
        read: row.read_count,
        analysed: row.analysed_count,
        added: row.proposed_count,
      };
    },
    async save(scan: LastMailScan) {
      if (access.kind !== "owner") throw new Error("Seul le relevé automatique enregistre son résultat.");
      // Column by column: nothing else than a date and numbers can slip in.
      const row: ScanRow & { user_id: string } = {
        user_id: access.ownerId,
        scanned_at: scan.scannedAt,
        read_count: scan.read,
        analysed_count: scan.analysed,
        proposed_count: scan.added,
      };
      await call("?on_conflict=user_id", { method: "POST", body: JSON.stringify(row) }, "resolution=merge-duplicates,return=minimal");
    },
  };
}
