import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import type { ProposalRepository } from "@/core/proposal";
import { buildSampleProposals } from "@/mocks/proposals";
import { browserCookieJar, visitorLocale } from "@/lib/tasks";
import { createDemoProposalRepository, DEMO_INBOX_COOKIE } from "./demo-repository";
import { createFileProposalRepository } from "./file-repository";
import { createSupabaseProposalRepository } from "./supabase-repository";
import { readAccessToken } from "@/lib/auth";
import { readSupabaseUserConfig } from "@/lib/tasks/supabase-table";

/** Where the real proposals wait (D30). PROPOSALS_FILE picks another path, like TASKS_FILE. */
export function proposalsFilePath(env: Record<string, string | undefined> = process.env): string {
  return env.PROPOSALS_FILE ?? "data/proposals.json";
}

/**
 * Picks where the proposals wait, with DATA_PROVIDER, like the tasks (D32, revisits D30):
 * - mock: the sample inbox, the visitor's choices kept in their own browser (online demo);
 * - file: the local file data/proposals.json;
 * - supabase: the signed-in user's own rows (US-7.5), so the inbox works online, on the phone.
 */
export function getProposalRepository(): ProposalRepository {
  const provider = process.env.DATA_PROVIDER ?? "mock";
  if (provider === "mock") {
    return createDemoProposalRepository(browserCookieJar(DEMO_INBOX_COOKIE), async () =>
      buildSampleProposals(todayIn(APP_TIME_ZONE), await visitorLocale(), new Date()),
    );
  }
  if (provider === "supabase") {
    return createSupabaseProposalRepository(readSupabaseUserConfig(process.env, readAccessToken));
  }
  return createFileProposalRepository(proposalsFilePath());
}
