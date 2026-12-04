"use server";

import { getAuthClient } from "@/lib/auth";
import { AuthError } from "@/lib/auth/gotrue";
import { authRequired } from "@/lib/auth/session";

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

  try {
    await getAuthClient().sendMagicLink(email);
  } catch (error) {
    if (error instanceof AuthError && error.reason === "rate_limited") return { status: "rate_limited", email };
    if (error instanceof AuthError && error.reason === "unknown_user") return { status: "sent", email };
    console.error("Lien magique non envoyé :", error instanceof Error ? error.message : error);
    return { status: "error", email };
  }
  return { status: "sent", email };
}
