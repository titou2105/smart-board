/**
 * PKCE ("proof key"): why a stolen sign-in link is useless on its own (US-5.2).
 * When the link is requested, this browser keeps a random secret (the verifier, in an httpOnly cookie)
 * and Supabase only receives its fingerprint (the challenge). The emailed link brings back a code that
 * Supabase trades for a session only together with the original secret: so it works in this browser only.
 */

export function createCodeVerifier(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** SHA-256 fingerprint of the verifier, base64url-encoded, as the PKCE standard ("S256") expects. */
export async function codeChallengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
