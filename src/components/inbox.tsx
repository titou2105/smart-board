import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { senderName, type TaskProposal } from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";
import { ProposalInbox, type ProposalInboxLabels, type ProposalView } from "@/components/proposal-inbox";
import { formLabels } from "@/components/task-list";
import { readAccessToken } from "@/lib/auth";
import { authRequired } from "@/lib/auth/session";
import { getProposalRepository } from "@/lib/proposals";

/**
 * The inbox (US-7.1): tasks proposed from emails, waiting above the list for the user's approval.
 * Hidden when there is nothing to validate, so the list stays the heart of the screen.
 */
export async function Inbox() {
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
        <span className="mt-1 block text-muted-foreground">{error instanceof TaskSourceError ? error.message : null}</span>
      </p>
    );
  }
  if (proposals.length === 0) return null;

  const format = await getFormatter();
  const views: ProposalView[] = proposals.map((proposal) => ({
    id: proposal.id,
    title: proposal.title,
    description: proposal.description,
    dueDate: proposal.dueDate,
    // dueDate is a calendar day: format it in UTC so it never shifts by a day.
    dueLong: format.dateTime(new Date(proposal.dueDate + "T00:00:00Z"), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
    fromLabel: t("from", { sender: senderName(proposal.origin.from) }),
    subject: proposal.origin.subject,
    url: proposal.origin.url,
  }));

  const f = await getTranslations("Form");
  const labels: ProposalInboxLabels = {
    due: t("due"),
    openMail: t("openMail"),
    accept: t("accept"),
    accepting: t("accepting"),
    edit: t("edit"),
    reject: t("reject"),
    rejecting: t("rejecting"),
    failed: t("failed"),
    demoFull: f("demoFull"),
    form: { ...formLabels(f), save: t("accept"), saving: t("accepting"), saveFailed: t("failed") },
  };

  return (
    <section aria-labelledby="inbox-heading" className="flex flex-col gap-3">
      <div>
        <h2 id="inbox-heading" className="text-xs font-semibold tracking-[.06em] text-primary uppercase">
          {t("heading")} · {proposals.length}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <ProposalInbox proposals={views} labels={labels} />
    </section>
  );
}
