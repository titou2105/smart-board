"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { classifyAssistantError, type AssistantFailure, type AssistantTurn } from "@/core/assistant";
import { addDays, APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import { proposalToTask } from "@/core/proposal";
import { isTaskCategory, TASK_STATUSES, type TaskDraft, type TaskSource, type TaskStatus } from "@/core/task";
import type { TaskChanges } from "@/core/task-file";
import { hasFieldErrors, validateTaskFields, type TaskFieldErrors } from "@/core/task-validation";
import { getTaskAssistant, isAssistantAvailable, isRealAssistant } from "@/lib/assistant";
import { clearSession, getAuthClient, readAccessToken } from "@/lib/auth";
import { authRequired } from "@/lib/auth/session";
import { MailAccessError } from "@/core/mail";
import { AuthRequiredError } from "@/core/task-repository";
import { buildProposalsFromMails, selectUnscannedMails } from "@/core/mail-detection";
import { getMailTaskDetector, isMailScanAvailable } from "@/lib/detection";
import { getMailReader } from "@/lib/mail";
import { getGmailTokenStore } from "@/lib/mail/token-store";
import { getProposalRepository } from "@/lib/proposals";
import { getTaskRepository, isDemoMode, resetDemoTasks, visitorLocale } from "@/lib/tasks";
import { DemoFullError } from "@/lib/tasks/demo-repository";

// Server Actions run on the server: the browser never touches data/tasks.json directly.
// Their inputs come from the browser, so each one checks them before use.

async function applyChange(id: string, changes: TaskChanges): Promise<{ ok: boolean; demoFull?: boolean }> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  try {
    await getTaskRepository().update(id, changes);
  } catch (error) {
    return { ok: false, demoFull: error instanceof DemoFullError };
  }
  refresh(); // re-render the page with the updated list and weekly summary
  return { ok: true };
}

/** "Réinitialiser" on the online demo (US-3.2): back to the sample list. Does nothing on real tasks. */
export async function resetDemo(): Promise<{ ok: boolean }> {
  if (!isDemoMode()) return { ok: false };
  await resetDemoTasks();
  refresh();
  return { ok: true };
}

/** Checks or unchecks a task from the list (US-2.5). */
export async function setTaskDone(id: string, done: boolean): Promise<{ ok: boolean }> {
  if (typeof done !== "boolean") return { ok: false };
  return applyChange(id, { status: done ? "done" : "todo" });
}

/** "Commencer", "Marquer comme faite", "Rouvrir" from the task detail (US-2.3). */
export async function setTaskStatus(id: string, status: TaskStatus): Promise<{ ok: boolean }> {
  if (!TASK_STATUSES.includes(status)) return { ok: false };
  return applyChange(id, { status });
}

/** State of the "correct a task" form, kept between submissions by useActionState. */
export interface TaskFormState {
  status: "idle" | "saved" | "error";
  errors?: TaskFieldErrors;
  /** What the user typed, so a refused form keeps its values. */
  values?: { title: string; description: string; dueDate: string; category?: string };
  /** Changes on each successful save, so the form knows it can switch back to the detail. */
  savedAt?: number;
  /** The online demo has no room left (US-3.2): the form suggests resetting it. */
  demoFull?: boolean;
}

/**
 * Corrects the title, description or due date of a task (US-2.6).
 * The fields are validated again here: never trust what the browser sends.
 */
export async function updateTaskFields(id: string, _previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const values = {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
  };
  const errors = validateTaskFields(values);
  if (hasFieldErrors(errors)) return { status: "error", errors, values };

  const result = await applyChange(id, values);
  return result.ok ? { status: "saved", savedAt: Date.now() } : { status: "error", values, demoFull: result.demoFull };
}

/**
 * Adds a task typed by hand in the app (US-2.2): status "todo", source "manual".
 * Category is optional: "" means none; any other value than perso / pro is refused.
 */
export async function createTask(_previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  return addTask(formData, "manual");
}

/**
 * Saves the card prepared by the assistant, once checked by the user (US-6.5).
 * Origin "Assistant" (source "claude-code") only when Claude Code really read the sentence; the mock stays "manual".
 * Decided on the server, from LLM_PROVIDER: the browser cannot pick another origin (it may still call this action
 * with a card typed by hand; harmless on the single-user local app, the only place where Claude Code runs).
 */
export async function createAssistantTask(_previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  return addTask(formData, isRealAssistant() ? "claude-code" : "manual");
}

async function addTask(formData: FormData, source: TaskSource): Promise<TaskFormState> {
  const values = {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
    category: String(formData.get("category") ?? "").trim(),
  };
  const errors = validateTaskFields(values);
  if (hasFieldErrors(errors)) return { status: "error", errors, values };
  if (values.category && !isTaskCategory(values.category)) return { status: "error", values };

  try {
    await getTaskRepository().add({ ...values, category: values.category || undefined, source });
  } catch (error) {
    return { status: "error", values, demoFull: error instanceof DemoFullError };
  }
  refresh();
  return { status: "saved", savedAt: Date.now() };
}

/** Longest sentence sent to the assistant: one sentence, not a whole email. */
const MAX_SENTENCE_LENGTH = 500;

/** The card prepared by the assistant, with the due date it understood written out ("Échéance comprise : vendredi 18 décembre"). */
export type PreparedCard = AssistantTurn & { dueLabel: string | null };

export type AskAssistantResult =
  | { ok: true; turn: PreparedCard }
  | { ok: false; error: "required" | "tooLong" | "unavailable" | AssistantFailure | "failed" };

/**
 * "Préparer la carte" (US-6.1): the assistant reads one sentence and returns a pre-filled card,
 * its missing fields and its question (D26). Nothing is saved here: the user still checks and saves the card.
 */
export async function askAssistant(sentence: string): Promise<AskAssistantResult> {
  if (typeof sentence !== "string" || !sentence.trim()) return { ok: false, error: "required" };
  if (sentence.length > MAX_SENTENCE_LENGTH) return { ok: false, error: "tooLong" };
  // The button is hidden when there is no assistant (D25); the server checks again, a request can skip the UI.
  if (!isAssistantAvailable()) return { ok: false, error: "unavailable" };

  const t = await getTranslations("Assistant");
  const questions = { title: t("questions.title"), description: t("questions.description"), dueDate: t("questions.dueDate") };
  try {
    const turn = await getTaskAssistant(questions).reply(sentence, {});
    // Written out on the server, in the interface language: the user checks the date Claude understood at a glance.
    const { dueDate } = turn.draft;
    const dueLabel =
      dueDate && !turn.missingFields.includes("dueDate")
        ? t("understoodDate", {
            date: (await getFormatter()).dateTime(new Date(dueDate + "T00:00:00Z"), {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "UTC",
            }),
          })
        : null;
    return { ok: true, turn: { ...turn, dueLabel } };
  } catch (error) {
    // The details stay in the server log; the user gets the kind of failure, shown as a clear message (US-6.6).
    console.error("[assistant]", error instanceof Error ? error.message : error);
    return { ok: false, error: classifyAssistantError(error) };
  }
}

/** "Supprimer", once confirmed in the task detail (US-4.1). There is no undo. */
export async function deleteTask(id: string): Promise<{ ok: boolean }> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  try {
    await getTaskRepository().delete(id);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

/**
 * Accepts a proposal from the inbox (US-7.1): adds the task (source "mail"), then removes the proposal.
 * The proposal is read again here, by its id: the browser never sends the proposed values themselves.
 */
async function acceptWith(id: string, edits: TaskDraft): Promise<{ ok: boolean; demoFull?: boolean }> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  const proposals = getProposalRepository();
  try {
    const proposal = (await proposals.list()).find((candidate) => candidate.id === id);
    const input = proposal && proposalToTask(proposal, edits);
    if (!input) return { ok: false };
    await getTaskRepository().add(input);
  } catch (error) {
    return { ok: false, demoFull: error instanceof DemoFullError };
  }
  try {
    await proposals.remove(id);
  } catch (error) {
    // The task is saved: only the proposal stays in the inbox, and the user can reject it.
    console.error("[inbox]", error instanceof Error ? error.message : error);
  }
  refresh();
  return { ok: true };
}

/** "Accepter" on a proposal, as proposed (US-7.1). */
export async function acceptProposal(id: string): Promise<{ ok: boolean; demoFull?: boolean }> {
  return acceptWith(id, {});
}

/** "Modifier" then "Accepter" (US-7.1): the edited fields are checked like any task form. */
export async function acceptEditedProposal(id: string, _previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const values = {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
  };
  const errors = validateTaskFields(values);
  if (hasFieldErrors(errors)) return { status: "error", errors, values };

  const result = await acceptWith(id, values);
  return result.ok ? { status: "saved", savedAt: Date.now() } : { status: "error", values, demoFull: result.demoFull };
}

/** "Rejeter" (US-7.1): the proposal leaves the inbox, nothing enters the list. */
export async function rejectProposal(id: string): Promise<{ ok: boolean }> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  // Accepting is guarded by the tasks' own login (US-5.2); rejecting touches no task, so it checks the session itself.
  if (authRequired(process.env.DATA_PROVIDER) && !(await readAccessToken())) return { ok: false };
  try {
    await getProposalRepository().remove(id);
  } catch {
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

export type ScanMailsResult =
  | { ok: true; added: number }
  | { ok: false; error: "unavailable" | "mailDisconnected" | AssistantFailure | "failed" };

/**
 * "Relever mes mails" (US-7.2): reads the recent emails, spots those that ask for an action, and drops one proposal
 * per email in the inbox. Only the proposal's own words and a link are saved, never the email (buildProposalsFromMails).
 */
export async function scanMails(): Promise<ScanMailsResult> {
  // The button is hidden when scanning is not possible; the server checks again, a request can skip the UI.
  if (!isMailScanAvailable()) return { ok: false, error: "unavailable" };
  if (authRequired(process.env.DATA_PROVIDER) && !(await readAccessToken())) return { ok: false, error: "unavailable" };
  try {
    const now = new Date();
    const proposals = getProposalRepository();
    // Only the emails never analysed go to the assistant (US-7.3); none new: no call at all.
    const mails = selectUnscannedMails(await getMailReader(process.env, getGmailTokenStore()).listRecent(), await proposals.scannedMailIds());
    if (mails.length === 0) return { ok: true, added: 0 };
    const detected = await getMailTaskDetector(todayIn(APP_TIME_ZONE, now), await visitorLocale()).detect(mails);
    // The emails are marked as analysed only now: if the assistant failed, the next scan tries them again.
    const added = await proposals.add(
      buildProposalsFromMails(mails, detected, now),
      mails.map((mail) => mail.id),
    );
    if (added > 0) refresh();
    return { ok: true, added };
  } catch (error) {
    // The details stay in the server log; the user gets the kind of failure, shown as a clear message (US-6.6).
    console.error("[scan]", error instanceof Error ? error.message : error);
    if (error instanceof MailAccessError) return { ok: false, error: "mailDisconnected" };
    // The online session expired during the scan: not the assistant's fault (reload the page to refresh it).
    if (error instanceof AuthRequiredError) return { ok: false, error: "unavailable" };
    return { ok: false, error: classifyAssistantError(error) };
  }
}

/** "Demain": moves the due date to tomorrow, in Paris time (US-2.3). */
export async function postponeToTomorrow(id: string): Promise<{ ok: boolean }> {
  return applyChange(id, { dueDate: addDays(todayIn(APP_TIME_ZONE), 1) });
}

/** "Se déconnecter" (US-5.2): ends the session on Supabase's side, forgets the cookies, back to the login page. */
export async function signOut(): Promise<void> {
  if (!authRequired(process.env.DATA_PROVIDER)) return;
  const accessToken = await readAccessToken();
  if (accessToken) {
    // Best effort: even if Supabase cannot be reached, this browser forgets the session.
    await getAuthClient().signOut(accessToken).catch(() => undefined);
  }
  clearSession(await cookies());
  redirect("/login");
}
