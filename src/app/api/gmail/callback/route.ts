import { NextResponse, type NextRequest } from "next/server";
import { AuthRequiredError } from "@/core/task-repository";
import { readAccessToken } from "@/lib/auth";
import { tokenExpiresSoon } from "@/lib/auth/session";
import { readGoogleClient } from "@/lib/mail/gmail-auth";
import { GMAIL_OAUTH_COOKIE, finishGmailConnect, type GmailConnectOutcome } from "@/lib/mail/gmail-web-connect";
import { canConnectGmailInApp, getGmailTokenStore } from "@/lib/mail/token-store";

/**
 * Where Google sends the user back after "Connecter Gmail" (US-7.6): /api/gmail/callback?code=…&state=…
 * Checks the answer against this browser's cookie, saves the token in Supabase (server side only),
 * then opens the board with a short message (?gmail=connected, cancelled or failed).
 */
export async function GET(request: NextRequest) {
  const home = new URL("/", request.url);
  if (!canConnectGmailInApp()) return NextResponse.redirect(home);

  let outcome: GmailConnectOutcome;
  try {
    // The proxy does not refresh the session on /api: check it before spending Google's one-time code.
    const session = await readAccessToken();
    if (!session || tokenExpiresSoon(session, Date.now() / 1000, 0)) throw new AuthRequiredError();
    outcome = await finishGmailConnect({
      params: request.nextUrl.searchParams,
      cookie: request.cookies.get(GMAIL_OAUTH_COOKIE)?.value,
      origin: request.nextUrl.origin,
      client: readGoogleClient(process.env),
      store: getGmailTokenStore(),
    });
  } catch (error) {
    // The Supabase session expired (about 1 hour, not refreshed on /api): "failed" on the board, whose visit
    // refreshes the session through the proxy, so the next "Connecter Gmail" works.
    // Google refused the code, granted other rights than reading, or Supabase refused: details in the log only.
    console.error("[gmail callback]", error instanceof AuthRequiredError ? "session expirée" : error instanceof Error ? error.message : error);
    outcome = "failed";
  }

  home.searchParams.set("gmail", outcome);
  const response = NextResponse.redirect(home);
  response.cookies.delete({ name: GMAIL_OAUTH_COOKIE, path: "/api/gmail" }); // single use
  return response;
}
