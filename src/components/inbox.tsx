import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { isScanStale, scanDateLabel, STALE_SCAN_HOURS, type LastMailScan } from "@/core/mail-scan";
import { senderName, type TaskProposal } from "@/core/proposal";
import { InboxFold } from "@/components/inbox-fold";
import { ProposalInbox, type ProposalInboxLabels, type ProposalView } from "@/components/proposal-inbox";
import { ScanMailsButton, type ScanMailsLabels } from "@/components/scan-mails-button";
import { formLabels } from "@/components/task-list";
import { readAccessToken } from "@/lib/auth";
import { authRequired } from "@/lib/auth/session";
import { isMailScanAvailable } from "@/lib/detection";
import { getProposalRepository } from "@/lib/proposals";
import { sourceErrorText } from "@/lib/source-error";
import { canConnectGmailInApp, getGmailTokenStore, getMailScanLog } from "@/lib/mail/token-store";

/** The message shown after coming back from Google's page (US-7.6): /?gmail=connected, cancelled or failed. */
const GMAIL_OUTCOMES = { connected: "gmailConnected", cancelled: "gmailCancelled", failed: "gmailFailed" } as const;

/**
 * The inbox (US-7.1): tasks proposed from emails, waiting for the user's approval, in one line to open (US-19.1).
 * Hidden when there is nothing to validate, so the list stays the heart of the screen, unless the emails can be
 * checked from here (US-7.2): then it stays, with its "Chercher dans mes mails" button.
 * What needs the user (Gmail disconnected, daily scan stopped, outcome of a connection) stays above the line, visible while it is closed.
 */
export async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection(); // proposals and today's date: render at request time
  // Real online tasks (US-5.2): no session, no inbox. The task list sends the visitor to the login page.
  if (authRequired(process.env.DATA_PROVIDER) && !(await readAccessToken())) return null;
  const t = await getTranslations("Inbox");

  let proposals: TaskProposal[];
  try {
    proposals = await getProposalRepository().list();
  } catch (error) {
    return (
      <p role="alert" className="rounded-lg border border-destructive bg-card p-4 text-sm">
        <span className="block font-medium text-destructive">{t("error")}</span>
        <span className="mt-1 block text-muted-foreground">{await sourceErrorText(error)}</span>
      </p>
    );
  }
  const canScan = isMailScanAvailable();
  if (proposals.length === 0 && !canScan) return null;
  // Online, Gmail is (re)connected from here instead of a terminal (US-7.6).
  const connectInApp = canScan && canConnectGmailInApp();
  // The daily scan only exists there too: nothing is said about it on the demo or with the local file.
  const [gmail, lastScan] = connectInApp ? await Promise.all([gmailState(searchParams), loadLastScan()]) : [null, undefined];
  const lastScanDate = lastScan ? scanDateLabel(lastScan.scannedAt, await getLocale()) : "";

  const format = await getFormatter();
  const views: ProposalView[] = proposals.map((proposal) => ({
    id: proposal.id,
    title: proposal.title,
    description: proposal.description,
    dueDate: proposal.dueDate,
    // dueDate is a calendar day: format it in UTC so it never shifts by a day. Empty when the email gave none.
    dueLong: proposal.dueDate
      ? format.dateTime(new Date(proposal.dueDate + "T00:00:00Z"), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
      : "",
    fromLabel: t("from", { sender: senderName(proposal.origin.from) }),
    mailSubject: t("openMailSubject", { subject: proposal.origin.subject }),
    url: proposal.origin.url,
  }));

  const f = await getTranslations("Form");
  const labels: ProposalInboxLabels = {
    due: t("due"),
    noDue: t("noDue"),
    openMail: t("openMail"),
    accept: t("accept"),
    chooseDate: t("chooseDate"),
    accepting: t("accepting"),
    edit: t("edit"),
    reject: t("reject"),
    rejecting: t("rejecting"),
    failed: t("failed"),
    demoFull: f("demoFull"),
    form: {
      ...formLabels(f, await getTranslations("Tasks")),
      save: t("accept"),
      saving: t("accepting"),
      saveFailed: t("failed"),
      toComplete: (await getTranslations("Assistant"))("toComplete"),
    },
  };

  const scanLabels: ScanMailsLabels = {
    scan: t("scan"),
    scanning: t("scanning"),
    none: t("scanNone"),
    one: t("scanOne"),
    many: t("scanMany"),
    errors: {
      unavailable: t("scanErrors.unavailable"),
      failed: t("scanErrors.failed"),
      absent: t("scanErrors.absent"),
      timeout: t("scanErrors.timeout"),
      invalid: t("scanErrors.invalid"),
      auth: t("scanErrors.auth"),
      apiKey: t("scanErrors.apiKey"),
      limit: t("scanErrors.limit"),
      mailDisconnected: t(connectInApp ? "scanErrors.mailReconnect" : "scanErrors.mailDisconnected"),
    },
  };

  const connectLink = gmail && (
    // A plain link to a route (not a page) that sends the browser on to Google's page. Not <Link>: it would
    // prefetch the route, i.e. start a connection behind the user's back.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      href="/api/gmail/connect"
      className="inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-semibold underline underline-offset-4 hover:bg-(--glass-surface-2)"
    >
      {gmail.connected ? t("gmailReconnect") : t("gmailConnect")}
    </a>
  );
  // Known to be disconnected: the link goes with the alert, in sight; otherwise it waits inside the line.
  const mustConnect = gmail?.connected === false;
  // Gmail disconnected already explains it: one alert is enough.
  const scanStopped = !mustConnect && lastScan != null && isScanStale(lastScan.scannedAt, new Date());

  return (
    <section aria-labelledby="inbox-heading" className="flex flex-col gap-3">
      {mustConnect && !gmail.outcome && (
        // The daily scan (US-7.7) runs with nobody watching: say here that it is stopped, not only when it fails.
        <div className="rounded-lg border border-destructive bg-card p-4 pb-2 text-sm">
          <p role="alert">{t("gmailDisconnected")}</p>
          <div className="-ml-4">{connectLink}</div>
        </div>
      )}
      {gmail?.outcome && (
        <div className="text-sm text-muted-foreground">
          <p role={gmail.outcome === "connected" ? "status" : "alert"}>{t(GMAIL_OUTCOMES[gmail.outcome])}</p>
          {mustConnect && <div className="-ml-4 text-foreground">{connectLink}</div>}
        </div>
      )}
      {scanStopped && (
        <p role="alert" className="rounded-lg border border-destructive bg-card p-4 text-sm">
          {t("lastScanStale", { hours: STALE_SCAN_HOURS, date: lastScanDate })}
        </p>
      )}
      <InboxFold count={proposals.length} labels={{ heading: t("heading"), open: t("open"), close: t("close") }}>
        <p className="text-sm text-muted-foreground">{proposals.length > 0 ? t("intro") : t("emptyIntro")}</p>
        {lastScan !== undefined && (
          <p className="text-sm text-muted-foreground">
            {lastScan
              ? t("lastScan", { date: lastScanDate, read: lastScan.read, analysed: lastScan.analysed, added: lastScan.added })
              : t("lastScanNone")}
          </p>
        )}
        {canScan && (
          <div className="flex flex-wrap items-start gap-2">
            <ScanMailsButton labels={scanLabels} />
            {!mustConnect && connectLink}
          </div>
        )}
        <ProposalInbox proposals={views} labels={labels} />
      </InboxFold>
    </section>
  );
}

/**
 * Whether a Gmail connection is saved (to say "Connecter" or "Reconnecter"), and the outcome of the last attempt.
 * `connected` is null when Supabase did not answer: then nothing is claimed about Gmail.
 * A saved token may still have expired at Google (7 days in Testing): the daily scan then forgets it (US-7.7),
 * so the next visit shows Gmail as disconnected.
 */
async function gmailState(searchParams: Promise<Record<string, string | string[] | undefined>>) {
  const value = (await searchParams).gmail;
  const outcome = typeof value === "string" && Object.hasOwn(GMAIL_OUTCOMES, value) ? (value as keyof typeof GMAIL_OUTCOMES) : null;
  let connected: boolean | null = null;
  try {
    connected = (await getGmailTokenStore().load()) !== null;
  } catch (error) {
    // Table missing (migration 005 not run) or Supabase unreachable: offer to connect rather than break the inbox.
    console.error("[gmail state]", error instanceof Error ? error.message : error);
  }
  return { connected, outcome };
}

/** The last daily scan (US-17.3): null when none was saved yet, undefined when unknown, and then nothing is said. */
async function loadLastScan(): Promise<LastMailScan | null | undefined> {
  try {
    return await getMailScanLog().load();
  } catch (error) {
    // Table missing (migration 008 not run) or Supabase unreachable: the inbox works as before.
    console.error("[last scan]", error instanceof Error ? error.message : error);
    return undefined;
  }
}
