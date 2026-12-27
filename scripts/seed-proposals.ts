/**
 * Puts the sample proposals (src/mocks/proposals.ts) into data/proposals.json, to try the inbox
 * with the real tasks (DATA_PROVIDER=file or supabase) without reading any email (for that: "Chercher dans mes mails", US-7.2).
 * Proposals already in the file are kept; a sample already there is not added twice.
 * Run: npm run proposals:seed
 */
import { existsSync } from "node:fs";
import { TaskSourceError } from "../src/core/task-repository";
import { APP_TIME_ZONE, todayIn } from "../src/core/due-groups";
import { emptyProposalFile, validateProposalFile } from "../src/core/proposal";
import { buildSampleProposals } from "../src/mocks/proposals";
import { createFileProposalRepository, saveProposalFile } from "../src/lib/proposals/file-repository";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const path = process.env.PROPOSALS_FILE ?? "data/proposals.json";
  try {
    const current = await createFileProposalRepository(path).list();
    const known = new Set(current.map((proposal) => proposal.id));
    const added = buildSampleProposals(todayIn(APP_TIME_ZONE), "fr", new Date()).filter((proposal) => !known.has(proposal.id));
    const file = { ...emptyProposalFile(), proposals: [...current, ...added] };
    const result = validateProposalFile(file);
    if (!result.ok) throw new TaskSourceError(`${path} serait invalide.`, result.errors);
    await saveProposalFile(path, result.file);
    console.log(`✅ ${added.length} proposition(s) fictive(s) ajoutée(s) dans ${path} (${result.file.proposals.length} en attente).`);
  } catch (error) {
    if (error instanceof TaskSourceError) {
      console.error(`❌ ${error.message}`);
      for (const detail of error.details) console.error(`  - ${detail}`);
      process.exit(1);
    }
    throw error;
  }
}

main();
