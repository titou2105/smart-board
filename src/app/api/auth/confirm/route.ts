import { NextResponse, type NextRequest } from "next/server";
import { getAuthClient, writeSession } from "@/lib/auth";
import { authRequired, VERIFIER_COOKIE } from "@/lib/auth/session";

/**
 * Where the emailed magic link lands (US-5.2), after Supabase checked it: /api/auth/confirm?code=…
 * Trades the code and this browser's PKCE secret for a session, stores it in httpOnly cookies, then opens the board.
 * Outside /[locale] on purpose: the proxy (languages, sign-in check) skips /api.
 */
export async function GET(request: NextRequest) {
  const home = new URL("/", request.url);
  if (!authRequired(process.env.DATA_PROVIDER)) return NextResponse.redirect(home);

  const code = request.nextUrl.searchParams.get("code");
  const verifier = request.cookies.get(VERIFIER_COOKIE)?.value;
  const failed = NextResponse.redirect(new URL("/login?error=link", request.url));
  // No verifier: the link was opened in another browser than the one that asked for it.
  if (!code || !verifier) return failed;

  try {
    const session = await getAuthClient().exchangeCode(code, verifier);
    const response = NextResponse.redirect(home);
    writeSession(response.cookies, session);
    response.cookies.delete(VERIFIER_COOKIE); // single use
    return response;
  } catch {
    // Link already used, expired (1 h) or forged: ask for a new one.
    return failed;
  }
}
