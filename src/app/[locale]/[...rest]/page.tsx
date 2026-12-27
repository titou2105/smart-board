import { notFound } from "next/navigation";

/**
 * Receives every address that no other page answers, to show ../not-found.tsx in the visitor's language (US-17.2).
 * Without it, Next.js shows its own English page: it does not know the language outside of [locale].
 */
export default function UnknownPage() {
  notFound();
}
