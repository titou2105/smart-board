// Mirrors docs/cockpit/backlog.json into GitHub Issues (labels, milestones, one issue per epic and story).
// backlog.json stays the source of truth: edits made on GitHub to managed fields are overwritten.
// Usage: npm run issues:sync -- --dry-run   (shows what would change, touches nothing)
//        npm run issues:sync                (creates and updates for real)
// Safe to re-run: existing issues are found by their saved URL or by the id in their title.
// New issue URLs are written back into the "issue" field of backlog.json.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import {
  type Backlog,
  type DesiredIssue,
  type ExistingIssue,
  type IssueChanges,
  LABELS,
  describeChanges,
  desiredIssues,
  diffIssue,
  findIssue,
  hasChanges,
  milestoneTitle,
} from "./lib/issues";

const BACKLOG_PATH = "docs/cockpit/backlog.json";
const dryRun = process.argv.includes("--dry-run");

/** Runs the gh CLI (no shell, so no quoting issues) and returns its text output. */
function gh(args: string[], input?: string): string {
  return execFileSync("gh", args, { input, encoding: "utf8" }).trim();
}

function readExistingIssues(repo: string): ExistingIssue[] {
  const raw = JSON.parse(
    gh(["issue", "list", "--repo", repo, "--state", "all", "--limit", "1000", "--json", "number,title,body,state,labels,milestone"]),
  ) as { number: number; title: string; body: string; state: string; labels: { name: string }[]; milestone: { title: string } | null }[];
  return raw.map((i) => ({
    number: i.number,
    title: i.title,
    body: i.body,
    state: i.state.toLowerCase() === "closed" ? "closed" : "open",
    labels: i.labels.map((l) => l.name),
    milestone: i.milestone?.title,
  }));
}

function ensureLabelsAndMilestones(repo: string, backlog: Backlog) {
  // --force updates the label if it already exists.
  for (const [name, color, description] of LABELS) {
    gh(["label", "create", name, "--repo", repo, "--color", color, "--description", description, "--force"]);
  }
  const existing = JSON.parse(gh(["api", `repos/${repo}/milestones?state=all&per_page=100`])) as { title: string }[];
  for (const m of backlog.milestones) {
    const title = milestoneTitle(m);
    if (!title || existing.some((x) => x.title === title)) continue;
    gh(["api", `repos/${repo}/milestones`, "-f", `title=${title}`, "-f", `description=${m.goal}`]);
    console.log(`Jalon créé : ${title}`);
  }
}

function createIssue(repo: string, desired: DesiredIssue): number {
  const args = ["issue", "create", "--repo", repo, "--title", desired.title, "--body-file", "-"];
  for (const label of desired.labels) args.push("--label", label);
  if (desired.milestone) args.push("--milestone", desired.milestone);
  const number = Number(gh(args, desired.body).split("/").pop());
  if (desired.state === "closed") gh(["issue", "close", String(number), "--repo", repo]);
  return number;
}

function updateIssue(repo: string, number: number, changes: IssueChanges) {
  const args = ["issue", "edit", String(number), "--repo", repo];
  if (changes.title !== undefined) args.push("--title", changes.title);
  if (changes.body !== undefined) args.push("--body-file", "-");
  for (const label of changes.addLabels) args.push("--add-label", label);
  for (const label of changes.removeLabels) args.push("--remove-label", label);
  if (changes.milestone === null) args.push("--remove-milestone");
  else if (changes.milestone !== undefined) args.push("--milestone", changes.milestone);
  if (args.length > 5) gh(args, changes.body);
  if (changes.state === "closed") gh(["issue", "close", String(number), "--repo", repo]);
  if (changes.state === "open") gh(["issue", "reopen", String(number), "--repo", repo]);
}

/** Attaches a story to its epic as a sub-issue (moving it if it was under another epic). */
function attachToEpic(repo: string, epicNumber: number, storyNumber: number, alreadyLinked: Set<number>) {
  if (alreadyLinked.has(storyNumber)) return;
  // The sub-issues API wants the internal issue id, not its number.
  const id = gh(["api", `repos/${repo}/issues/${storyNumber}`, "--jq", ".id"]);
  gh(["api", "-X", "POST", `repos/${repo}/issues/${epicNumber}/sub_issues`, "-F", `sub_issue_id=${id}`, "-F", "replace_parent=true"]);
}

function main() {
  const backlog = JSON.parse(readFileSync(BACKLOG_PATH, "utf8")) as Backlog;
  const repo = backlog.project.repo ?? gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
  const desired = desiredIssues(backlog);
  const existing = readExistingIssues(repo);
  console.log(`${repo} : ${desired.length} issues attendues, ${existing.length} déjà sur GitHub.${dryRun ? " (simulation)" : ""}\n`);

  if (!dryRun) ensureLabelsAndMilestones(repo, backlog);

  const numbers = new Map<string, number>(); // backlog id → issue number
  let created = 0;
  let updated = 0;
  let backlogChanged = false;

  for (const want of desired) {
    const current = findIssue(want, existing);
    let number: number;
    if (!current) {
      console.log(`+ ${want.title}${want.state === "closed" ? " (fermée)" : ""}`);
      created++;
      if (dryRun) continue;
      number = createIssue(repo, want);
    } else {
      number = current.number;
      const changes = diffIssue(want, current);
      if (hasChanges(changes)) {
        console.log(`~ #${number} ${want.title} : ${describeChanges(changes).join(" · ")}`);
        updated++;
        if (!dryRun) updateIssue(repo, number, changes);
      }
    }
    numbers.set(want.id, number);
    const url = `https://github.com/${repo}/issues/${number}`;
    if (!dryRun && want.item.issue !== url) {
      want.item.issue = url;
      backlogChanged = true;
    }
  }

  if (!dryRun) {
    // Sub-issues: each story under its epic.
    for (const epic of desired.filter((d) => !d.parentId)) {
      const epicNumber = numbers.get(epic.id)!;
      const children = desired.filter((d) => d.parentId === epic.id);
      if (!children.length) continue;
      const linked = new Set(
        (JSON.parse(gh(["api", `repos/${repo}/issues/${epicNumber}/sub_issues?per_page=100`])) as { number: number }[]).map((i) => i.number),
      );
      for (const story of children) attachToEpic(repo, epicNumber, numbers.get(story.id)!, linked);
    }
  }

  console.log(`\n${created} à créer, ${updated} à mettre à jour, ${desired.length - created - updated} déjà à jour.`);
  if (backlogChanged) {
    writeFileSync(BACKLOG_PATH, JSON.stringify(backlog, null, 2) + "\n");
    console.log(`Liens des issues recopiés dans ${BACKLOG_PATH} : régénère le cockpit.`);
  }
}

main();
