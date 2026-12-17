/**
 * Measures the assistant on 20 sentences whose expected card is known (US-6.4):
 * prints, per sentence, which fields are right, then the rate of correct fields.
 * Run: npm run assistant:eval                              (mock: free, instant, to check the script itself)
 *      npm run assistant:eval -- --provider claude-code    (the real local Claude Code: free, about a minute)
 *      npm run assistant:eval -- --provider claude         (the Claude API: paid, a few cents; prints the cost.
 *                                                           ASSISTANT_MODEL picks the model, Haiku 5.5 by default)
 * Not part of `npm run check`: the score is a measure to compare after each change, not a pass/fail test.
 */
import { existsSync } from "node:fs";
import { formatRate, runEval, summarize, type CaseResult } from "../src/core/assistant-eval";
import type { AssistantQuestions, TaskAssistant } from "../src/core/assistant";
import { REQUIRED_FIELDS } from "../src/core/task";
import { createClaudeAssistant, readClaudeModel } from "../src/lib/assistant/claude";
import { createClaudeCodeAssistant } from "../src/lib/assistant/claude-code";
import { createMockAssistant } from "../src/lib/assistant/mock";
import { ASSISTANT_EVAL_SET } from "../src/mocks/assistant-eval-cases";

// ANTHROPIC_API_KEY and ASSISTANT_MODEL, for --provider claude.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PROVIDERS = ["mock", "claude-code", "claude"] as const;
type EvalProvider = (typeof PROVIDERS)[number];

/** The questions do not count in the score: any text will do. */
const QUESTIONS: AssistantQuestions = { title: "Quoi ?", description: "Détails ?", dueDate: "Pour quand ?" };

/** Claude Code and API calls run 4 at a time: about a minute for the 20 sentences. */
const CLAUDE_CONCURRENCY = 4;

/** Price in dollars per million tokens (input, output), to print what an API run cost. Thinking counts as output. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** Tokens used by the API run, added up answer after answer. */
const usage = { input: 0, output: 0, answers: 0 };

function readProvider(args: string[]): EvalProvider {
  const index = args.indexOf("--provider");
  const value = index === -1 ? "mock" : args[index + 1];
  if (!(PROVIDERS as readonly string[]).includes(value)) {
    console.error(`❌ --provider inconnu : "${value}". Valeurs possibles : ${PROVIDERS.join(", ")}.`);
    process.exit(1);
  }
  return value as EvalProvider;
}

function buildAssistant(provider: EvalProvider): TaskAssistant {
  if (provider === "mock") return createMockAssistant(QUESTIONS);
  // The reference day is given as "now", so "demain" has one right answer whatever the day the script runs.
  const referenceNoon = new Date(`${ASSISTANT_EVAL_SET.today}T12:00:00Z`);
  if (provider === "claude-code") return createClaudeCodeAssistant(QUESTIONS, undefined, () => referenceNoon);
  // No daily cap here: the evaluation is a deliberate run of 20 calls, and it prints what they cost.
  return createClaudeAssistant(QUESTIONS, {
    now: () => referenceNoon,
    onUsage: (answer) => {
      usage.input += answer.input_tokens;
      usage.output += answer.output_tokens;
      usage.answers += 1;
    },
  });
}

/** What the API run cost, from the tokens it used. */
function printCost(model: string) {
  const price = PRICES[model];
  console.log(`\nTokens : ${usage.input} en entrée, ${usage.output} en sortie (réflexion comprise), ${usage.answers} réponses.`);
  if (!price) return console.log(`Prix inconnu pour ${model} : ajoute-le dans PRICES.`);
  const dollars = (usage.input * price.input + usage.output * price.output) / 1_000_000;
  const perCard = usage.answers ? dollars / usage.answers : 0;
  console.log(`Coût (${model}) : ${dollars.toFixed(4)} $ en tout, soit ${(perCard * 100).toFixed(3)} centime par carte.`);
}

function printCase(result: CaseResult, index: number) {
  const marks = REQUIRED_FIELDS.map((field) => `${result.scores[field] ? "✓" : "✗"} ${field}`).join("  ");
  console.log(`${String(index + 1).padStart(2)}. ${marks}  « ${result.sentence} »`);
  if (result.error) {
    console.log(`    ⚠️  ${result.error}`);
    return;
  }
  for (const field of REQUIRED_FIELDS) {
    if (!result.scores[field]) console.log(`    ${field} obtenu : ${JSON.stringify(result.draft[field] ?? "")}`);
  }
}

async function main() {
  const provider = readProvider(process.argv.slice(2));
  const { cases, today } = ASSISTANT_EVAL_SET;
  const label = provider === "claude" ? `claude (${readClaudeModel(process.env)})` : provider;
  console.log(`Évaluation de l'assistant « ${label} » sur ${cases.length} phrases (jour de référence : ${today})\n`);

  const concurrency = provider === "mock" ? 1 : CLAUDE_CONCURRENCY;
  const results = await runEval(buildAssistant(provider), ASSISTANT_EVAL_SET, concurrency);
  results.forEach(printCase);

  const summary = summarize(results.map((result) => result.scores));
  console.log("\nChamps correctement extraits :");
  for (const field of REQUIRED_FIELDS) console.log(`  ${field.padEnd(12)} ${formatRate(summary.byField[field])}`);
  console.log(`  ${"total".padEnd(12)} ${formatRate(summary.overall)}`);
  if (provider === "claude") printCost(readClaudeModel(process.env));
  const failures = results.filter((result) => result.error).length;
  if (failures) {
    console.log(`\n⚠️  ${failures} appel(s) en échec, comptés comme faux.`);
    process.exitCode = 1; // a failed call usually means the assistant is not usable: worth noticing in a terminal
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
