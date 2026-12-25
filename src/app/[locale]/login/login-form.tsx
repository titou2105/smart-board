"use client";

import { useActionState } from "react";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";
import { requestMagicLink, type LoginState } from "./actions";

/** Without network the call itself rejects: show it as an error, with the address still filled in. */
function sendLink(state: LoginState, formData: FormData): Promise<LoginState> {
  return attempt<LoginState, LoginState>(() => requestMagicLink(state, formData), { status: "error", email: String(formData.get("email") ?? "") });
}

export interface LoginFormLabels {
  email: string;
  submit: string;
  sending: string;
  /** Contains "{email}", replaced by the address typed. */
  sent: string;
  invalid: string;
  rateLimited: string;
  error: string;
}

// text-lg on phones: iPhone Safari zooms into any field under 16px when it gets the focus (text-base is 15px).
const FIELD =
  "min-h-11 w-full rounded-md border border-muted-foreground bg-background px-3 py-2 text-lg sm:text-base focus-visible:outline-2 focus-visible:outline-ring";
const LABEL = "text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase";
const BUTTON = "inline-flex min-h-11 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60";

export function LoginForm({ labels }: { labels: LoginFormLabels }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(sendLink, { status: "idle" });

  const sent = state.status === "sent";
  const message =
    state.status === "invalid" ? labels.invalid
    : state.status === "rate_limited" ? labels.rateLimited
    : state.status === "error" ? labels.error
    : null;

  return (
    <>
      {/* Always there, even empty: a screen reader only reads what changes inside a region it already knows. */}
      <p role="status" className={sent ? "rounded-md border bg-card p-4" : "sr-only"}>
        {sent ? labels.sent.replace("{email}", state.email ?? "") : ""}
      </p>
      {!sent && (
        <form action={formAction} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="login-email" className={LABEL}>
              {labels.email}
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              defaultValue={state.email}
              aria-invalid={state.status === "invalid"}
              aria-describedby={message ? "login-error" : undefined}
              className={cn(FIELD, state.status === "invalid" && "border-destructive")}
            />
          </div>
          {message && (
            <p id="login-error" role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <button type="submit" disabled={pending} className={cn(BUTTON, "bg-primary text-primary-foreground")}>
            {pending ? labels.sending : labels.submit}
          </button>
        </form>
      )}
    </>
  );
}
