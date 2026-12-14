import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import type { ProposalRepository } from "@/core/proposal";
import { buildSampleProposals } from "@/mocks/proposals";
import { browserCookieJar, visitorLocale } from "@/lib/tasks";
import { createDemoProposalRepository, DEMO_INBOX_COOKIE } from "./demo-repository";
import { createFileProposalRepository } from "./file-repository";

/** Where the real proposals wait (D30). PROPOSALS_FILE picks another path, like TASKS_FILE. */
export function proposalsFilePath(env: Record<string, string | undefined> = process.env): string {
  return env.PROPOSALS_FILE ?? "data/proposals.json";
}

/**
 * Picks where the proposals wait, with DATA_PROVIDER (D30):
 * - mock: the sample inbox, the visitor's choices kept in their own browser (online demo);
 * - file and supabase: the local file data/proposals.json. Detection runs locally with Claude Code (D29),
 *   so Thomas validates where it runs; accepted tasks still go where the tasks are (file or Supabase).
 *   Online, the file does not exist: the inbox stays empty until proposals move to Supabase (US-6.3).
 */
export function getProposalRepository(): ProposalRepository {
  if ((process.env.DATA_PROVIDER ?? "mock") === "mock") {
    return createDemoProposalRepository(browserCookieJar(DEMO_INBOX_COOKIE), async () =>
      buildSampleProposals(todayIn(APP_TIME_ZONE), await visitorLocale(), new Date()),
    );
  }
  return createFileProposalRepository(proposalsFilePath());
}
