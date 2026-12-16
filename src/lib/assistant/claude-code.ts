import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import {
  AssistantError,
  buildTurn,
  InvalidAssistantReplyError,
  parseAssistantDraft,
  type AssistantQuestions,
  type AssistantTurn,
  type TaskAssistant,
} from "@/core/assistant";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import type { TaskDraft } from "@/core/task";

/**
 * Runs the local Claude Code once and returns what it printed.
 * Passed in so the tests can use a fake Claude Code, without calling the real one.
 */
export type ClaudeCodeRunner = (args: string[], input: string) => Promise<string>;

/** What Claude must return: the JSON Schema given to `claude -p --json-schema`, and to the API (US-6.3). */
export const CARD_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    dueDate: { type: "string" },
  },
  required: ["title", "description", "dueDate"],
  additionalProperties: false,
};

/** A short sentence should take a few seconds; past this, the call is stopped and the user is told (US-6.6). */
const TIMEOUT_MS = 60_000;

/** "samedi 12 décembre 2026 (2026-12-12)": the weekday helps Claude resolve "avant vendredi". */
export function describeToday(today: string): string {
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(today + "T12:00:00Z"));
  return `${weekday} ${today}`;
}

export function buildSystemPrompt(today: string): string {
  return [
    "You turn one sentence written by a busy person into a to-do card.",
    `Today is ${describeToday(today)} (time zone ${APP_TIME_ZONE}).`,
    "Return only the JSON object asked for:",
    "- title: a short action, in the language of the sentence (e.g. \"Appeler le plombier\").",
    "- description: only details actually given in the sentence (context, place, person); empty string if none. Never invent.",
    "- dueDate: the due date as YYYY-MM-DD, resolved from today (\"avant vendredi\" = the coming Friday; \"demain\" = tomorrow); empty string if the sentence gives no date.",
  ].join("\n");
}

/**
 * Arguments of `claude -p`: one answer shaped by `schema`, no tools, no session kept, no project or user settings
 * (so no hooks). Shared with the email detector (US-7.2).
 */
export function buildClaudeCodeArgs(schema: object, systemPrompt: string, model = "haiku"): string[] {
  return [
    "-p",
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(schema),
    "--system-prompt",
    systemPrompt,
    "--model",
    model,
    "--tools",
    "",
    "--setting-sources",
    "",
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
}

/** Arguments of `claude -p` for one card. */
export function buildClaudeArgs(today: string): string[] {
  return buildClaudeCodeArgs(CARD_SCHEMA, buildSystemPrompt(today));
}

/**
 * Reads the JSON printed by `claude -p --output-format json`.
 * With --json-schema, the card is in structured_output; older versions put it as text in result.
 */
export function readClaudeOutput(stdout: string): unknown {
  let envelope: { is_error?: boolean; result?: unknown; structured_output?: unknown };
  try {
    envelope = JSON.parse(stdout);
  } catch {
    throw new InvalidAssistantReplyError("Claude Code n'a pas renvoyé de JSON");
  }
  if (envelope.is_error) {
    const reason = String(envelope.result ?? "erreur inconnue");
    const message = `Claude Code a échoué : ${reason}`;
    if (isSignInError(reason)) throw new AssistantError("auth", message);
    throw new Error(message);
  }
  if (envelope.structured_output !== undefined) return envelope.structured_output;
  if (typeof envelope.result === "string") {
    try {
      return JSON.parse(envelope.result);
    } catch {
      throw new InvalidAssistantReplyError("la carte n'est pas du JSON");
    }
  }
  throw new InvalidAssistantReplyError("aucune carte dans la réponse");
}

/** Longest output read from Claude Code: a card is a few hundred bytes. */
const MAX_OUTPUT_BYTES = 1_000_000;

/**
 * The environment given to Claude Code: the app's own, without its secrets.
 * Without ANTHROPIC_API_KEY, Claude Code uses the subscription instead of billing the API.
 */
function claudeEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const secret of ["ANTHROPIC_API_KEY", "SUPABASE_SECRET_KEY", "GOOGLE_CLIENT_SECRET"]) delete env[secret];
  return env;
}

/** Claude Code's words when its sign-in has expired (then `claude auth login` fixes it). */
function isSignInError(text: string): boolean {
  return /authenticat|log ?in|unauthori[sz]ed|oauth/i.test(text);
}

/**
 * Builds the runner that starts a program and reads what it prints. Server-side only: the browser never reaches it.
 * `command` is the program and its first arguments: `claude` in the app, a small fake program in the tests.
 */
export const createClaudeRunner = (command: string[] = ["claude"], timeoutMs = TIMEOUT_MS): ClaudeCodeRunner => (args, input) =>
  new Promise((resolve, reject) => {
    const [program, ...firstArgs] = command;
    // Run outside the project folder, so Claude Code does not load this project's CLAUDE.md.
    const child = spawn(program, [...firstArgs, ...args], { cwd: tmpdir(), env: claudeEnv(), windowsHide: true });
    let stdout = "";
    let stderr = "";
    let stoppedBecause: "timeout" | "tooLong" | null = null;
    // Our own timer rather than spawn's `timeout` option: we then know why the program was stopped.
    const timer = setTimeout(() => {
      stoppedBecause = "timeout";
      child.kill();
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT_BYTES && stoppedBecause === null) {
        stoppedBecause = "tooLong";
        child.kill();
      }
    });
    child.stderr.on("data", (chunk) => (stderr = (stderr + chunk).slice(-2000)));
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      // ENOENT: there is no `claude` program on this computer (or not in the PATH of the app).
      const kind = error.code === "ENOENT" ? "absent" : null;
      const message = `Impossible de lancer Claude Code : ${error.message}`;
      reject(kind ? new AssistantError(kind, message) : new Error(message));
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (stoppedBecause === "timeout") return reject(new AssistantError("timeout", `Claude Code arrêté après ${timeoutMs / 1000} s.`));
      if (stoppedBecause === "tooLong") return reject(new InvalidAssistantReplyError("réponse beaucoup trop longue"));
      if (signal) return reject(new Error(`Claude Code arrêté (${signal}).`));
      // `claude -p` may exit with an error code while still printing a JSON error: let readClaudeOutput explain it.
      if (code !== 0 && !stdout.trim()) {
        const message = `Claude Code a échoué (code ${code}) : ${stderr.trim()}`;
        return reject(isSignInError(stderr) ? new AssistantError("auth", message) : new Error(message));
      }
      resolve(stdout);
    });
    // A program that stops early (or never starts) closes its input: that is reported above, not as a crash.
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });

/** Starts the real `claude` program. */
export const runClaudeCode = createClaudeRunner();

/**
 * The assistant backed by the local Claude Code (US-6.5): uses Thomas's Claude Code subscription, at no extra cost.
 * Only for the app run on the computer (D25): never on the online app, where `claude` does not exist.
 */
export function createClaudeCodeAssistant(
  questions: AssistantQuestions,
  run: ClaudeCodeRunner = runClaudeCode,
  now: () => Date = () => new Date(),
): TaskAssistant {
  return {
    async reply(message: string, draft: TaskDraft): Promise<AssistantTurn> {
      const today = todayIn(APP_TIME_ZONE, now());
      const stdout = await run(buildClaudeArgs(today), `Sentence: ${message.trim()}`);
      const understood = parseAssistantDraft(readClaudeOutput(stdout));
      // What the user already filled in wins over what Claude understood.
      return buildTurn({ ...understood, ...draft }, questions);
    },
  };
}
