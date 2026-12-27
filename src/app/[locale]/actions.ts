"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { classifyAssistantError, type AssistantFailure, type AssistantTurn } from "@/core/assistant";
import { addDays, APP_TIME_ZONE, canPostponeToTomorrow, todayIn } from "@/core/due-groups";
import { proposalToTask } from "@/core/proposal";
import { isIsoDate, isTaskCategory, TASK_STATUSES, type TaskCategory, type TaskDraft, type TaskSource, type TaskStatus } from "@/core/task";
import type { TaskChanges } from "@/core/task-file";
import { hasFieldErrors, validateTaskFields, type TaskFieldErrors } from "@/core/task-validation";
import { getTaskAssistant, isAssistantAvailable, isRealAssistant } from "@/lib/assistant";
import { clearSession, getAuthClient, readAccessToken } from "@/lib/auth";
import { authRequired } from "@/lib/auth/session";
import { MailAccessError } from "@/core/mail";
import { AuthRequiredError } from "@/core/task-repository";
import { scanMailbox } from "@/core/mail-scan";
import { getMailTaskDetector, isMailScanAvailable } from "@/lib/detection";
import { getMailReader } from "@/lib/mail";
import { getGmailTokenStore } from "@/lib/mail/token-store";
import { getProposalRepository } from "@/lib/proposals";
import { getTaskRepository, isDemoMode, resetDemoTasks, visitorLocale } from "@/lib/tasks";
import { DemoFullError } from "@/lib/tasks/demo-repository";
import { logSourceError } from "@/lib/source-error";

// Server Actions run on the server: the browser never touches data/tasks.json directly.
// Their inputs come from the browser, so each one checks them before use.

/** Did it work? `demoFull`: the online demo has no room left (US-3.2), the user must reset it. */
interface ActionResult {
  ok: boolean;
  demoFull?: boolean;
}

/** What the confirmation message needs to know about the task just added (US-19.2). */
export interface SavedTask {
  id: string;
  category?: string;
}

async function applyChange(id: string, changes: TaskChanges): Promise<ActionResult> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  try {
    await getTaskRepository().update(id, changes);
  } catch (error) {
    logSourceError("update", error);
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
export async function setTaskDone(id: string, done: boolean): Promise<ActionResult> {
  if (typeof done !== "boolean") return { ok: false };
  return applyChange(id, { status: done ? "done" : "todo" });
}

/** "Commencer", "Marquer comme faite", "Rouvrir" from the task detail (US-2.3), and "Annuler" after them (US-19.2). */
export async function setTaskStatus(id: string, status: TaskStatus): Promise<ActionResult> {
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
  /** The task just added, for the confirmation message (US-19.2). */
  task?: SavedTask;
  /** The online demo has no room left (US-3.2): the form suggests resetting it. */
  demoFull?: boolean;
}

/**
 * Corrects the title, description, due date (US-2.6) or category (US-19.3) of a task.
 * The fields are validated again here: never trust what the browser sends.
 */
export async function updateTaskFields(id: string, _previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const values = {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
    category: String(formData.get("category") ?? "").trim(),
  };
  const errors = validateTaskFields(values);
  if (hasFieldErrors(errors)) return { status: "error", errors, values };

  // "" removes the category. Another label than perso / pro is the one /tache gave the task, offered as "keep it":
  // it is left out of the changes, so the browser can never write a label of its own.
  const { category, ...fields } = values;
  const result = await applyChange(id, category === "" || isTaskCategory(category) ? values : fields);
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

  let task: SavedTask;
  try {
    const { id, category } = await getTaskRepository().add({ ...values, category: values.category || undefined, source });
    task = { id, category };
  } catch (error) {
    logSourceError("add", error);
    return { status: "error", values, demoFull: error instanceof DemoFullError };
  }
  refresh();
  return { status: "saved", savedAt: Date.now(), task };
}

/** Longest sentence sent to the assistant: one sentence, not a whole email. */
const MAX_SENTENCE_LENGTH = 500;

/** The card prepared by the assistant, with the due date it understood written out ("Échéance comprise : vendredi 18 décembre"). */
export type PreparedCard = AssistantTurn & { dueLabel: string | null };

export type AskAssistantResult =
  | { ok: true; turn: PreparedCard }
  | { ok: false; error: "required" | "tooLong" | "unavailable" | AssistantFailure | "failed" };

/**
 * "Préparer la tâche" (US-6.1): the assistant reads one sentence and returns a pre-filled card,
 * its missing fields and its question (D26). Nothing is saved here: the user still checks and saves the card.
 */
export async function askAssistant(sentence: string): Promise<AskAssistantResult> {
  if (typeof sentence !== "string" || !sentence.trim()) return { ok: false, error: "required" };
  if (sentence.length > MAX_SENTENCE_LENGTH) return { ok: false, error: "tooLong" };
  // The button is hidden when there is no assistant (D25); the server checks again, a request can skip the UI.
  if (!isAssistantAvailable()) return { ok: false, error: "unavailable" };

  const t = await getTranslations("Assistant");
  const questions = { title: t("questions.title"), dueDate: t("questions.dueDate") };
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
  } catch (error) {
    logSourceError("delete", error);
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

type AcceptResult = { ok: true; task: SavedTask } | { ok: false; demoFull?: boolean };

/**
 * Accepts a proposal from the inbox (US-7.1): adds the task (source "mail"), then removes the proposal.
 * The proposal is read again here, by its id: the browser never sends the proposed values themselves.
 */
async function acceptWith(id: string, edits: TaskDraft & { category?: TaskCategory }): Promise<AcceptResult> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  const proposals = getProposalRepository();
  let task: SavedTask;
  try {
    const proposal = (await proposals.list()).find((candidate) => candidate.id === id);
    const input = proposal && proposalToTask(proposal, edits);
    if (!input) return { ok: false };
    const { id: taskId, category } = await getTaskRepository().add(input);
    task = { id: taskId, category };
  } catch (error) {
    logSourceError("inbox", error);
    return { ok: false, demoFull: error instanceof DemoFullError };
  }
  try {
    await proposals.remove(id);
  } catch (error) {
    // The task is saved: only the proposal stays in the inbox, and the user can reject it.
    logSourceError("inbox", error);
  }
  refresh();
  return { ok: true, task };
}

/** "Ajouter" on a proposal, as proposed (US-7.1), with the category picked on the card (US-19.3; "" means none). */
export async function acceptProposal(id: string, category: string): Promise<AcceptResult> {
  if (category === "") return acceptWith(id, {});
  return typeof category === "string" && isTaskCategory(category) ? acceptWith(id, { category }) : { ok: false };
}

/** "Modifier" then "Ajouter" (US-7.1): the edited fields are checked like any task form. */
export async function acceptEditedProposal(id: string, _previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const values = {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    dueDate: String(formData.get("dueDate") ?? "").trim(),
    category: String(formData.get("category") ?? "").trim(),
  };
  const errors = validateTaskFields(values);
  if (hasFieldErrors(errors)) return { status: "error", errors, values };
  const { category, ...fields } = values;
  if (category !== "" && !isTaskCategory(category)) return { status: "error", values };

  const result = await acceptWith(id, { ...fields, category: category || undefined });
  return result.ok ? { status: "saved", savedAt: Date.now(), task: result.task } : { status: "error", values, demoFull: result.demoFull };
}

/** "Rejeter" (US-7.1): the proposal leaves the inbox, nothing enters the list. */
export async function rejectProposal(id: string): Promise<{ ok: boolean }> {
  return changeInbox(id, "remove");
}

/** "Annuler" after a rejection (US-19.2): the proposal waits in the inbox again. */
export async function restoreProposal(id: string): Promise<{ ok: boolean }> {
  return changeInbox(id, "restore");
}

async function changeInbox(id: string, change: "remove" | "restore"): Promise<{ ok: boolean }> {
  if (typeof id !== "string" || !id.trim()) return { ok: false };
  // Accepting is guarded by the tasks' own login (US-5.2); rejecting touches no task, so it checks the session itself.
  if (authRequired(process.env.DATA_PROVIDER) && !(await readAccessToken())) return { ok: false };
  try {
    await getProposalRepository()[change](id);
  } catch (error) {
    logSourceError("inbox", error);
    return { ok: false };
  }
  refresh();
  return { ok: true };
}

export type ScanMailsResult =
  | { ok: true; added: number }
  | { ok: false; error: "unavailable" | "mailDisconnected" | AssistantFailure | "failed" };

/**
 * "Chercher dans mes mails" (US-7.2): reads the recent emails, spots those that ask for an action, and drops one proposal
 * per email in the inbox. Only the proposal's own words and a link are saved, never the email (buildProposalsFromMails).
 */
export async function scanMails(): Promise<ScanMailsResult> {
  // The button is hidden when scanning is not possible; the server checks again, a request can skip the UI.
  if (!isMailScanAvailable()) return { ok: false, error: "unavailable" };
  if (authRequired(process.env.DATA_PROVIDER) && !(await readAccessToken())) return { ok: false, error: "unavailable" };
  try {
    const now = new Date();
    const { added } = await scanMailbox({
      reader: getMailReader(process.env, getGmailTokenStore()),
      proposals: getProposalRepository(),
      detector: getMailTaskDetector(todayIn(APP_TIME_ZONE, now), await visitorLocale()),
      now,
    });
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

/** "Demain": moves the due date to tomorrow, in Paris time (US-2.3). Refused when that would bring it closer (US-19.2). */
export async function postponeToTomorrow(id: string): Promise<ActionResult> {
  const today = todayIn(APP_TIME_ZONE);
  try {
    // The button is hidden in that case; checked again here, as the page may have been open since yesterday.
    const task = (await getTaskRepository().list()).find((candidate) => candidate.id === id);
    if (!task || !canPostponeToTomorrow(task, today)) {
      refresh(); // the page is out of date: show the task as it is now, without the button
      return { ok: false };
    }
  } catch (error) {
    logSourceError("postpone", error);
    return { ok: false };
  }
  return applyChange(id, { dueDate: addDays(today, 1) });
}

/** "Annuler" after "Demain" (US-19.2): back to the due date the task had. */
export async function restoreDueDate(id: string, dueDate: string): Promise<ActionResult> {
  if (typeof dueDate !== "string" || !isIsoDate(dueDate)) return { ok: false };
  return applyChange(id, { dueDate });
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
