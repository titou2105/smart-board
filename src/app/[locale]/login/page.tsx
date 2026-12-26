import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { authRequired } from "@/lib/auth/session";
import { ERROR_TEXT } from "@/components/styles";
import { LoginForm } from "./login-form";

/** "Me connecter" (US-5.2): an email field, then "check your inbox". No password. */
export default async function LoginPage({ params, searchParams }: PageProps<"/[locale]/login">) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The demo and the local file have no accounts: nothing to sign in to.
  if (!authRequired(process.env.DATA_PROVIDER)) redirect("/");

  const t = await getTranslations("Login");

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-[2rem] leading-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </header>
      {/* Reads the URL at request time; the rest of the page stays static. */}
      <Suspense>
        <LinkError searchParams={searchParams} message={t("linkInvalid")} />
      </Suspense>
      <LoginForm
        labels={{
          email: t("email"),
          submit: t("submit"),
          sending: t("sending"),
          sent: t.raw("sent") as string,
          invalid: t("invalid"),
          rateLimited: t("rateLimited"),
          error: t("error"),
        }}
      />
    </main>
  );
}

/** "?error=link": the emailed link was already used, expired, or opened in another browser. */
async function LinkError({ searchParams, message }: { searchParams: PageProps<"/[locale]/login">["searchParams"]; message: string }) {
  const { error } = await searchParams;
  if (error !== "link") return null;
  return (
    <p role="alert" className={ERROR_TEXT}>
      {message}
    </p>
  );
}
