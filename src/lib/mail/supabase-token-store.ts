import { createSupabaseRest, type SupabaseConfig } from "@/lib/tasks/supabase-table";
import type { GmailToken, GmailTokenStore } from "./gmail-auth";

/**
 * The Gmail connection kept in Supabase (US-7.6), one row per account (supabase/migrations/005-gmail-tokens.sql),
 * so the online app can read the emails. Only the app's server calls this: with the user's session (httpOnly cookie)
 * the security rules (RLS) let it reach that user's row only. The token is never sent to the browser.
 */

/** A row as stored in Postgres (snake_case columns). */
interface TokenRow {
  refresh_token: string;
  access_token: string;
  expires_at: string;
  scope: string;
}

export function toTokenRow(token: GmailToken): TokenRow {
  return {
    refresh_token: token.refreshToken,
    access_token: token.accessToken,
    expires_at: new Date(token.expiresAt).toISOString(),
    scope: token.scope,
  };
}

export function fromTokenRow(row: TokenRow): GmailToken {
  return {
    refreshToken: row.refresh_token,
    accessToken: row.access_token,
    expiresAt: new Date(row.expires_at).getTime(),
    scope: row.scope,
  };
}

export function createSupabaseTokenStore(config: SupabaseConfig, fetchFn: typeof fetch = fetch): GmailTokenStore {
  const { call, ownerFilter } = createSupabaseRest(config, "gmail_tokens", fetchFn);
  // The user's row gets its user_id from the column default (auth.uid()); the scripts' owner sets it by hand.
  const owner = config.access.kind === "owner" ? { user_id: config.access.ownerId } : {};

  return {
    async load() {
      const response = await call(`?select=refresh_token,access_token,expires_at,scope${ownerFilter}`);
      const rows = (await response.json()) as TokenRow[];
      return rows[0] ? fromTokenRow(rows[0]) : null;
    },
    async save(token) {
      // One row per account: connecting again (or refreshing the access token) replaces it.
      const row = { ...toTokenRow(token), ...owner, updated_at: new Date().toISOString() };
      await call("?on_conflict=user_id", { method: "POST", body: JSON.stringify(row) }, "resolution=merge-duplicates,return=minimal");
    },
    async clear() {
      // PostgREST refuses a DELETE without a filter: "user_id not null" reaches the user's own row (RLS) or the owner's.
      await call(`?user_id=not.is.null${ownerFilter}`, { method: "DELETE" });
    },
  };
}
