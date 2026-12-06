import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { clearSession, getAuthClient, writeSession } from "./lib/auth";
import { AuthError, type Session } from "./lib/auth/gotrue";
import { ACCESS_COOKIE, authRequired, REFRESH_COOKIE, refreshFailureEndsSession, routeFor, tokenExpiresSoon } from "./lib/auth/session";

// Next.js 16 "proxy" (formerly middleware), run before every page:
// 1. languages: detects the language and rewrites "/" to "/en" or "/fr" internally (next-intl);
// 2. sign-in (US-5.2, only when DATA_PROVIDER=supabase): extends the session before it expires,
//    and sends visitors without a session to /login.
const handleLanguages = createMiddleware(routing);

export default async function proxy(request: NextRequest) {
  if (!authRequired(process.env.DATA_PROVIDER)) return handleLanguages(request);

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  // The access token lasts one hour: trade the refresh token for a new pair shortly before.
  let refreshed: Session | undefined;
  let refreshFailed = false;
  if (refreshToken && (!accessToken || tokenExpiresSoon(accessToken, Date.now() / 1000))) {
    try {
      refreshed = await getAuthClient().refresh(refreshToken);
    } catch (error) {
      // Revoked or already used: sign in again. Supabase unreachable: keep the session and retry next time.
      refreshFailed = refreshFailureEndsSession(error instanceof AuthError ? error.reason : undefined);
    }
  }
  const signedIn = Boolean(refreshed || (accessToken && !refreshFailed));

  const route = routeFor(request.nextUrl.pathname, signedIn);
  const response =
    route === "to-login" ? NextResponse.redirect(new URL("/login", request.url))
    : route === "to-home" ? NextResponse.redirect(new URL("/", request.url))
    : handleLanguages(request);

  // Cookies set here also reach this same request's page, not only the browser.
  if (refreshed) writeSession(response.cookies, refreshed);
  if (refreshFailed) clearSession(response.cookies);
  return response;
}

export const config = {
  // Skip API routes, Next.js internals, files with an extension (images, favicon, manifest…)
  // and the home screen icons (exactly /icon/<size> and /apple-icon: US-5.3), which the phone fetches without a session.
  matcher: "/((?!api|_next|_vercel|icon/\\d+$|apple-icon$|.*\\..*).*)",
};
