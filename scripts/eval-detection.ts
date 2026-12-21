/**
 * Measures the mail scan on the 20 sample emails, whose answer is known (needsAction) (US-7.4):
 * which emails got a task, which were missed or wrongly picked, and, for the API, what one scan costs.
 * Run: npm run detection:eval                              (mock: free, instant, to check the script itself)
 *      npm run detection:eval -- --provider claude-code    (the real local Claude Code: free, about a minute)
 *      npm run detection:eval -- --provider claude         (the Claude API: paid, less than a cent with Haiku 5.5)
 * Not part of `npm run check`: a measure, not a pass/fail test.
 */
import { existsSync } from "node:fs";
import { createMemoryUsageCounter } from "../src/core/assistant-limit";
import type { MailTaskDetector } from "../src/core/mail-detection";
import { readClaudeModel } from "../src/lib/assistant/claude";
import { createClaudeDetector } from "../src/lib/detection/claude";
import { createClaudeCodeDetector } from "../src/lib/detection/claude-code";
import { detectSampleTasks } from "../src/mocks/proposals";
import { buildSampleMails } from "../src/mocks/mails";
import { apiCost } from "./lib/api-prices";

// ANTHROPIC_API_KEY and ASSISTANT_MODEL, for --provider claude.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PROVIDERS = ["mock", "claude-code", "claude"] as const;
type EvalProvider = (typeof PROVIDERS)[number];

/** A fixed day, so the deadlines found can be read against the same calendar whatever the day the script runs. */
const NOW = new Date("2026-12-14T09:00:00Z");

const usage = { input: 0, output: 0 };

function readProvider(args: string[]): EvalProvider {
  const index = args.indexOf("--provider");
  const value = index === -1 ? "mock" : args[index + 1];
  if (!(PROVIDERS as readonly string[]).includes(value)) {
    console.error(`❌ --provider inconnu : "${value}". Valeurs possibles : ${PROVIDERS.join(", ")}.`);
    process.exit(1);
  }
  return value as EvalProvider;
}

function buildDetector(provider: EvalProvider): MailTaskDetector {
  if (provider === "mock") return { detect: async (mails) => detectSampleTasks(mails, "2026-12-14", "fr") };
  if (provider === "claude-code") return createClaudeCodeDetector(undefined, () => NOW);
  // A deliberate single call: its own counter, not the app's daily one.
  return createClaudeDetector({
    counter: createMemoryUsageCounter(() => "eval"),
    max: 1,
    now: () => NOW,
    onUsage: (answer) => {
      usage.input += answer.input_tokens;
      usage.output += answer.output_tokens;
    },
  });
}

async function main() {
  const provider = readProvider(process.argv.slice(2));
  const mails = buildSampleMails(NOW);
  console.log(`Relevé de ${mails.length} mails fictifs avec ${provider}…\n`);
  const tasks = await buildDetector(provider).detect(mails);
  const found = new Map(tasks.map((task) => [task.mailId, task]));

  let right = 0;
  for (const mail of mails) {
    const task = found.get(mail.id);
    const ok = mail.needsAction === !!task;
    if (ok) right += 1;
    const verdict = ok ? "✓" : mail.needsAction ? "✗ oublié" : "✗ en trop";
    const detail = task ? `→ ${task.title}${task.dueDate ? ` (${task.dueDate})` : ""}` : "";
    console.log(`${verdict.padEnd(10)} ${mail.subject.slice(0, 50).padEnd(50)} ${detail}`);
  }
  console.log(`\nMails bien classés : ${right}/${mails.length}.`);

  if (provider === "claude") {
    const model = readClaudeModel(process.env);
    console.log(`Tokens : ${usage.input} en entrée, ${usage.output} en sortie (réflexion comprise).`);
    const dollars = apiCost(model, usage.input, usage.output);
    console.log(dollars === null ? `Prix inconnu pour ${model}.` : `Coût du relevé (${model}) : ${(dollars * 100).toFixed(3)} centime.`);
  }
}

main().catch((error) => {
  console.error("❌", error instanceof Error ? error.message : error);
  process.exit(1);
});
