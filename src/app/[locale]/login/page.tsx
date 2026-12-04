import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { authRequired } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

/** "Me connecter" (US-5.2): an email field, then "check your inbox". No password. */
export default async function LoginPage({ params, searchParams }: PageProps<"/[locale]/login">) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The demo and the local file have no accounts: nothing to sign in to.
  if (!authRequired(process.env.DATA_PROVIDER)) redirect("/");

  const t = await getTranslations("Login");
  const { error } = await searchParams;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </header>
      {error === "link" && (
        <p role="alert" className="text-sm text-destructive">
          {t("linkInvalid")}
        </p>
      )}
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
