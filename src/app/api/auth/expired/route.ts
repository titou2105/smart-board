import { NextResponse, type NextRequest } from "next/server";
import { clearSession } from "@/lib/auth";

/**
 * The database refused the session (revoked or forged token) although it is not expired yet (US-5.2).
 * A page cannot delete cookies while rendering, so it sends the browser here: forget the session, then /login.
 * Without this, the proxy would still see a session and send /login straight back to the board.
 */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url));
  clearSession(response.cookies);
  return response;
}
