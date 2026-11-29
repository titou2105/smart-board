// Pure logic for mirroring docs/cockpit/backlog.json into GitHub Issues.
// No network calls here, so it can be unit-tested; scripts/sync-issues.ts does the gh calls.
// backlog.json stays the source of truth: GitHub is only a copy.

export interface Milestone {
  id: string; // "M1"… or "LATER"
  title: string;
  goal: string;
}
export interface Epic {
  id: string;
  milestone: string;
  title: string;
  description: string;
  issue?: string;
}
export interface Story {
  id: string;
  epic: string;
  title: string;
  story: string;
  criteria: string[];
  size: "S" | "M" | "L";
  status: "todo" | "in_progress" | "done";
  tech?: boolean;
  note?: string;
  issue?: string;
}
export interface Backlog {
  project: { repo?: string };
  milestones: Milestone[];
  epics: Epic[];
  stories: Story[];
}

/** What an issue should look like on GitHub, computed from the backlog. */
export interface DesiredIssue {
  id: string; // backlog id, e.g. "US-4.4" or "E4"
  title: string;
  body: string;
  labels: string[];
  milestone?: string;
  state: "open" | "closed";
  parentId?: string; // stories are attached to their epic as sub-issues
  item: Epic | Story; // the backlog element, to write the issue URL back
}

/** An issue as read from GitHub (only the fields we compare). */
export interface ExistingIssue {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  labels: string[];
  milestone?: string;
}

// Labels owned by the script: it may add or remove these, never the others.
export const LABELS: [name: string, color: string, description: string][] = [
  ["epic", "5319e7", "Grand bloc fonctionnel, regroupe des US"],
  ["us", "1d76db", "User story"],
  ["tech", "fbca04", "Story technique"],
  ["taille:S", "c2e0c6", "1 session"],
  ["taille:M", "7bcf8f", "2 sessions"],
  ["taille:L", "2e8b57", "3 sessions ou plus, à découper"],
  ["en cours", "d93f0b", "En cours de réalisation"],
  ["plus tard", "bfbfbf", "Après l'horizon actuel"],
];
const MANAGED_LABELS = new Set(LABELS.map(([name]) => name));

const SOURCE_LINE = "_Source : `docs/cockpit/backlog.json` (ne pas modifier ici, la synchro écrase les changements)._";

/** GitHub milestone title, e.g. "M1 — Capture via Claude Code". No milestone for LATER. */
export function milestoneTitle(m: Milestone | undefined): string | undefined {
  return m && m.id !== "LATER" ? `${m.id} — ${m.title}` : undefined;
}

function epicBody(epic: Epic, stories: Story[], milestone?: string): string {
  return [
    `**Jalon** : ${milestone ?? "plus tard"}`,
    "",
    epic.description,
    "",
    stories.length ? "Les user stories sont rattachées en sous-issues." : "EPIC pas encore découpé en US.",
    "",
    SOURCE_LINE,
  ].join("\n");
}

function storyBody(story: Story, epic: Epic): string {
  const done = story.status === "done";
  const criteria = story.criteria.length
    ? story.criteria.map((c) => `- [${done ? "x" : " "}] ${c}`)
    : ["- [ ] _À préciser avant de démarrer_"];
  return [
    story.story,
    "",
    "### Critères d'acceptation",
    ...criteria,
    ...(story.note ? ["", `**Note** : ${story.note}`] : []),
    "",
    `**EPIC** : ${epic.id} — ${epic.title} · **Taille** : ${story.size}`,
    "",
    SOURCE_LINE,
  ].join("\n");
}

/** Computes every issue the backlog wants on GitHub: one per epic, one per story. */
export function desiredIssues(backlog: Backlog): DesiredIssue[] {
  const result: DesiredIssue[] = [];
  for (const epic of backlog.epics) {
    const milestone = milestoneTitle(backlog.milestones.find((m) => m.id === epic.milestone));
    const later = !milestone ? ["plus tard"] : [];
    const stories = backlog.stories.filter((s) => s.epic === epic.id);
    // An epic is closed once it has stories and all of them are done.
    const epicDone = stories.length > 0 && stories.every((s) => s.status === "done");
    result.push({
      id: epic.id,
      title: `${epic.id} — ${epic.title}`,
      body: epicBody(epic, stories, milestone),
      labels: ["epic", ...later],
      milestone,
      state: epicDone ? "closed" : "open",
      item: epic,
    });
    for (const story of stories) {
      result.push({
        id: story.id,
        title: `${story.id} — ${story.title}`,
        body: storyBody(story, epic),
        labels: [
          "us",
          `taille:${story.size}`,
          ...(story.tech ? ["tech"] : []),
          ...(story.status === "in_progress" ? ["en cours"] : []),
          ...later,
        ],
        milestone,
        state: story.status === "done" ? "closed" : "open",
        parentId: epic.id,
        item: story,
      });
    }
  }
  return result;
}

/** Issue number at the end of a GitHub issue URL, or undefined. */
export function issueNumber(url: string | undefined): number | undefined {
  const match = url?.match(/\/issues\/(\d+)$/);
  return match ? Number(match[1]) : undefined;
}

/**
 * Finds the GitHub issue matching a backlog element: first by the URL saved in the backlog,
 * otherwise by the id at the start of the title ("US-4.4 — …"), so a renamed title is not duplicated.
 */
export function findIssue(desired: DesiredIssue, existing: ExistingIssue[]): ExistingIssue | undefined {
  const number = issueNumber(desired.item.issue);
  if (number !== undefined) {
    const byNumber = existing.find((i) => i.number === number);
    if (byNumber) return byNumber;
  }
  return existing.find((i) => i.title.startsWith(`${desired.id} — `));
}

/** What must change on an existing issue so it matches the backlog. Empty fields = nothing to do. */
export interface IssueChanges {
  title?: string;
  body?: string;
  addLabels: string[];
  removeLabels: string[];
  milestone?: string | null; // null = remove the milestone
  state?: "open" | "closed";
}

// GitHub may return bodies with Windows line endings: compare without them.
const normalize = (text: string) => text.replace(/\r\n/g, "\n").trim();

export function diffIssue(desired: DesiredIssue, current: ExistingIssue): IssueChanges {
  const changes: IssueChanges = {
    addLabels: desired.labels.filter((l) => !current.labels.includes(l)),
    // Only labels owned by the script are removed: labels added by hand stay.
    removeLabels: current.labels.filter((l) => MANAGED_LABELS.has(l) && !desired.labels.includes(l)),
  };
  if (current.title !== desired.title) changes.title = desired.title;
  if (normalize(current.body) !== normalize(desired.body)) changes.body = desired.body;
  if ((current.milestone ?? undefined) !== desired.milestone) changes.milestone = desired.milestone ?? null;
  if (current.state !== desired.state) changes.state = desired.state;
  return changes;
}

export function hasChanges(changes: IssueChanges): boolean {
  return (
    changes.addLabels.length > 0 ||
    changes.removeLabels.length > 0 ||
    changes.title !== undefined ||
    changes.body !== undefined ||
    changes.milestone !== undefined ||
    changes.state !== undefined
  );
}

/** One readable line per change, for the dry run and the logs. */
export function describeChanges(changes: IssueChanges): string[] {
  const lines: string[] = [];
  if (changes.title !== undefined) lines.push(`titre → « ${changes.title} »`);
  if (changes.body !== undefined) lines.push("texte mis à jour");
  if (changes.addLabels.length) lines.push(`+ labels : ${changes.addLabels.join(", ")}`);
  if (changes.removeLabels.length) lines.push(`- labels : ${changes.removeLabels.join(", ")}`);
  if (changes.milestone !== undefined) lines.push(`jalon → ${changes.milestone ?? "aucun"}`);
  if (changes.state === "closed") lines.push("fermée");
  if (changes.state === "open") lines.push("rouverte");
  return lines;
}
