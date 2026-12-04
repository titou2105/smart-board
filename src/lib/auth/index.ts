import { cookies } from "next/headers";
import { readSupabaseUrl } from "@/lib/tasks/supabase-table";
import { createAuthClient, type AuthClient, type Session } from "./gotrue";
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookieOptions } from "./session";

/**
 * Server-side glue between Supabase Auth and Next.js cookies (US-5.2).
 * Only used when DATA_PROVIDER=supabase; the demo and the local file never sign in.
 */

type Env = Record<string, string | undefined>;

/** The Supabase Auth client, built from SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. */
export function getAuthClient(env: Env = process.env): AuthClient {
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!publishableKey) throw new Error("La connexion demande SUPABASE_PUBLISHABLE_KEY dans .env.local (voir docs/supabase.md).");
  return createAuthClient({ url: readSupabaseUrl(env), publishableKey });
}

/** Anything that can set and delete cookies: the cookies() store, or a NextResponse's cookies in the proxy. */
interface CookieWriter {
  set(name: string, value: string, options: ReturnType<typeof sessionCookieOptions>): unknown;
  delete(name: string): unknown;
}

export function writeSession(jar: CookieWriter, session: Session): void {
  const options = sessionCookieOptions(process.env.NODE_ENV === "production");
  jar.set(ACCESS_COOKIE, session.accessToken, options);
  jar.set(REFRESH_COOKIE, session.refreshToken, options);
}

export function clearSession(jar: CookieWriter): void {
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/** The signed-in user's access token for this request (already refreshed by the proxy if needed). */
export async function readAccessToken(): Promise<string | undefined> {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}
