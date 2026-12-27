import { getTranslations } from "next-intl/server";
import { TaskSourceError } from "@/core/task-repository";

/** Writes the whole cause in the server log (terminal, or Vercel → Logs): the screen never shows it (US-19.5). */
export function logSourceError(scope: string, error: unknown): void {
  console.error(`[${scope}]`, error instanceof Error ? error.message : error, error instanceof TaskSourceError ? error.details : []);
}

/**
 * What to do when the tasks or the inbox could not be read, for the error box.
 * The cause names files, variables or commands: it goes to the server log only.
 */
export async function sourceErrorText(error: unknown): Promise<string> {
  logSourceError("source", error);
  return (await getTranslations("Tasks"))("errorHint");
}
