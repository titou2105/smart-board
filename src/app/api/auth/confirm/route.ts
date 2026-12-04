import { NextResponse, type NextRequest } from "next/server";
import { getAuthClient, writeSession } from "@/lib/auth";
import { authRequired } from "@/lib/auth/session";

/**
 * Where the emailed magic link lands (US-5.2): /api/auth/confirm?token_hash=…&type=email.
 * Trades the token for a session, stores it in httpOnly cookies, then opens the board.
 * Outside /[locale] on purpose: the proxy (languages, sign-in check) skips /api.
 */
export async function GET(request: NextRequest) {
  const home = new URL("/", request.url);
  if (!authRequired(process.env.DATA_PROVIDER)) return NextResponse.redirect(home);

  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const failed = NextResponse.redirect(new URL("/login?error=link", request.url));
  if (!tokenHash) return failed;

  try {
    const session = await getAuthClient().verifyLink(tokenHash);
    const response = NextResponse.redirect(home);
    writeSession(response.cookies, session);
    return response;
  } catch {
    // Link already used, expired (1 h) or forged: ask for a new one.
    return failed;
  }
}
