import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE } from "@/lib/auth/session";
import { readGoogleClient } from "@/lib/mail/gmail-auth";
import { GMAIL_OAUTH_COOKIE, gmailOAuthCookieOptions, startGmailConnect } from "@/lib/mail/gmail-web-connect";
import { canConnectGmailInApp } from "@/lib/mail/token-store";

/**
 * "Connecter Gmail" (US-7.6): sends the signed-in user to Google's page, which asks for gmail.readonly only.
 * Outside /[locale] on purpose, like /api/auth/confirm: the proxy (languages, sign-in check) skips /api.
 */
export async function GET(request: NextRequest) {
  if (!canConnectGmailInApp()) return NextResponse.redirect(new URL("/", request.url));
  // The token is saved with the user's account: no session, sign in first.
  if (!request.cookies.get(ACCESS_COOKIE)) return NextResponse.redirect(new URL("/login", request.url));

  try {
    const { authUrl, cookie } = startGmailConnect(readGoogleClient(process.env), request.nextUrl.origin);
    const response = NextResponse.redirect(authUrl);
    response.cookies.set(GMAIL_OAUTH_COOKIE, cookie, gmailOAuthCookieOptions(process.env.NODE_ENV === "production"));
    return response;
  } catch (error) {
    // GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing: the details go to the server log only.
    console.error("[gmail connect]", error instanceof Error ? error.message : error);
    return NextResponse.redirect(new URL("/?gmail=failed", request.url));
  }
}
