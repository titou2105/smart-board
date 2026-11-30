/**
 * Lists the 20 latest emails in the terminal (US-8.2). Run: npm run mail:list
 * The mailbox comes from MAIL_PROVIDER in .env.local (mock by default, gmail after npm run mail:connect).
 * Like the app, it uses the sample emails when DATA_PROVIDER=mock (demo mode).
 */
import { existsSync } from "node:fs";
import { DEFAULT_MAIL_LIMIT } from "../src/core/mail";
import { getMailReader } from "../src/lib/mail";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DATE_FORMAT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

async function main(): Promise<void> {
  const isDemo = (process.env.DATA_PROVIDER ?? "mock") === "mock";
  const provider = isDemo ? "mock (démo)" : (process.env.MAIL_PROVIDER ?? "mock");
  const mails = await getMailReader(process.env).listRecent(DEFAULT_MAIL_LIMIT);
  console.log(`📬 ${mails.length} derniers mails — source : ${provider}\n`);
  mails.forEach((mail, index) => {
    console.log(`${String(index + 1).padStart(2)}. ${DATE_FORMAT.format(new Date(mail.receivedAt))} · ${mail.from}`);
    console.log(`    ${mail.subject}`);
    console.log(`    ${mail.snippet.slice(0, 100)}${mail.snippet.length > 100 ? "…" : ""}`);
  });
}

main().catch((error: unknown) => {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
