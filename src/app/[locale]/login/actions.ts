"use server";

import { cookies, headers } from "next/headers";
import { getAuthClient } from "@/lib/auth";
import { AuthError } from "@/lib/auth/gotrue";
import { codeChallengeFor, createCodeVerifier } from "@/lib/auth/pkce";
import { authRequired, sessionCookieOptions, VERIFIER_COOKIE, VERIFIER_MAX_AGE_SECONDS } from "@/lib/auth/session";

/** State of the login form, kept between submissions by useActionState. */
export interface LoginState {
  status: "idle" | "sent" | "invalid" | "rate_limited" | "error";
  email?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Recevoir le lien": asks Supabase to email a sign-in link (US-5.2).
 * An unknown address gets the same "check your inbox" answer as a known one,
 * so the page never tells a stranger which emails have an account.
 */
export async function requestMagicLink(_previous: LoginState, formData: FormData): Promise<LoginState> {
  if (!authRequired(process.env.DATA_PROVIDER)) return { status: "error" };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { status: "invalid", email };

  // The emailed link comes back to this same site. Supabase also checks it against its allowed Redirect URLs.
  const origin = (await headers()).get("origin");
  if (!origin) return { status: "error", email };

  // This browser keeps the PKCE secret; Supabase only gets its fingerprint.
  const verifier = createCodeVerifier();
  try {
    await getAuthClient().sendMagicLink(email, {
      redirectTo: `${origin}/api/auth/confirm`,
      codeChallenge: await codeChallengeFor(verifier),
    });
  } catch (error) {
    // Nothing was sent: keep the secret of a link already on its way, if any.
    if (error instanceof AuthError && error.reason === "rate_limited") return { status: "rate_limited", email };
    // Unknown address: no email left, but the answer (cookie included) looks the same as for a real account.
    if (!(error instanceof AuthError && error.reason === "unknown_user")) {
      console.error("Lien magique non envoyé :", error instanceof Error ? error.message : error);
      return { status: "error", email };
    }
  }
  // Saved only once the email is on its way (or would be, for an unknown address): it must match the link inside it.
  (await cookies()).set(VERIFIER_COOKIE, verifier, {
    ...sessionCookieOptions(process.env.NODE_ENV === "production"),
    maxAge: VERIFIER_MAX_AGE_SECONDS,
  });
  return { status: "sent", email };
}
