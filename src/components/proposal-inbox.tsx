"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { acceptEditedProposal, acceptProposal, rejectProposal, restoreProposal, type TaskFormState } from "@/app/[locale]/actions";
import { useNotice } from "@/components/notice";
import { TaskForm, type TaskFormLabels } from "@/components/task-form";
import { attempt } from "@/lib/attempt";
import { useRefocus } from "@/lib/use-refocus";
import { cn } from "@/lib/utils";

/** One proposal, already formatted and translated on the server. */
export interface ProposalView {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  /** "jeudi 17 décembre"; empty when the email gave no deadline. */
  dueLong: string;
  /** "Mail de Cabinet dentaire du Parc". */
  fromLabel: string;
  /** Read after "Voir le mail" by a screen reader: which email the link opens. */
  mailSubject: string;
  url: string;
}

export interface ProposalInboxLabels {
  due: string;
  /** Shown instead of the date when the email gave none: "Accepter" then opens the form to pick one. */
  noDue: string;
  openMail: string;
  accept: string;
  accepting: string;
  edit: string;
  reject: string;
  rejecting: string;
  failed: string;
  demoFull: string;
  /** The edit form: its "save" button reads "Accepter". */
  form: TaskFormLabels;
}

const FAILED = { ok: false } as const;
/** An accepted or rejected card takes the focused button away: the message gets the focus, then this heading. */
const HEADING = "inbox-heading";
const BUTTON = "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60 sm:flex-none";

/**
 * The proposals waiting in the inbox (US-7.1): accept as is, edit then accept, or reject.
 * One card at a time is edited, so the form's field ids stay unique on the page.
 */
export function ProposalInbox({ proposals, labels }: { proposals: ProposalView[]; labels: ProposalInboxLabels }) {
  const [editingId, setEditingId] = useState<string | null>(null);

  if (proposals.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3">
      {proposals.map((proposal) => (
        <ProposalCard
          key={proposal.id}
          proposal={proposal}
          labels={labels}
          editing={editingId === proposal.id}
          onEdit={(editing) => setEditingId(editing ? proposal.id : null)}
        />
      ))}
    </ul>
  );
}

function ProposalCard({
  proposal,
  labels,
  editing,
  onEdit,
}: {
  proposal: ProposalView;
  labels: ProposalInboxLabels;
  editing: boolean;
  onEdit: (editing: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  const rememberFocus = useRefocus(pending);
  const [action, setAction] = useState<"accept" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  // Leaving the form gives the focus back to "Modifier", which opened it.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) editButtonRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const notify = useNotice();
  // Announced here rather than in the form's onSaved: the refresh may remove this card, and its form, before that runs.
  const acceptEdited = useMemo(
    () => async (previous: TaskFormState, formData: FormData) => {
      const state = await acceptEditedProposal(proposal.id, previous, formData);
      if (state.task) notify({ kind: "added", task: state.task, returnTo: HEADING });
      return state;
    },
    [proposal.id, notify],
  );

  function run(kind: "accept" | "reject") {
    rememberFocus();
    setError(null);
    setAction(kind);
    startTransition(async () => {
      // On success the page refreshes without this card; on failure the card stays with a message.
      if (kind === "accept") {
        const result = await attempt(() => acceptProposal(proposal.id), FAILED);
        if (result.ok) notify({ kind: "added", task: result.task, returnTo: HEADING });
        else setError("demoFull" in result && result.demoFull ? labels.demoFull : labels.failed);
      } else {
        const result = await attempt(() => rejectProposal(proposal.id), FAILED);
        if (result.ok) notify({ kind: "rejected", undo: () => restoreProposal(proposal.id), returnTo: HEADING });
        else setError(labels.failed);
      }
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-card">
      <p className="text-sm text-muted-foreground">
        {proposal.fromLabel} ·{" "}
        <a href={proposal.url} target="_blank" rel="noopener noreferrer" className="-my-3 inline-flex min-h-11 items-center underline underline-offset-4">
          {labels.openMail}
          <span className="sr-only">{proposal.mailSubject}</span>
        </a>
      </p>
      {editing ? (
        <TaskForm
          action={acceptEdited}
          initial={{ title: proposal.title, description: proposal.description, dueDate: proposal.dueDate }}
          labels={labels.form}
          onCancel={() => onEdit(false)}
          onSaved={() => onEdit(false)}
        />
      ) : (
        <>
          <div>
            <h3 className="font-medium break-words">{proposal.title}</h3>
            <p className="mt-1 text-sm break-words text-muted-foreground">{proposal.description}</p>
            <p className="mt-1 text-sm">{proposal.dueDate ? `${labels.due} ${proposal.dueLong}` : labels.noDue}</p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => (proposal.dueDate ? run("accept") : onEdit(true))} className={cn(BUTTON, "bg-accent-soft text-primary dark:text-foreground")}>
              {pending && action === "accept" ? labels.accepting : labels.accept}
            </button>
            <button ref={editButtonRef} type="button" disabled={pending} onClick={() => onEdit(true)} className={cn(BUTTON, "bg-secondary")}>
              {labels.edit}
            </button>
            <button type="button" disabled={pending} onClick={() => run("reject")} className={cn(BUTTON, "text-muted-foreground hover:bg-secondary")}>
              {pending && action === "reject" ? labels.rejecting : labels.reject}
            </button>
          </div>
        </>
      )}
    </li>
  );
}
