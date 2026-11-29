import { describe, expect, it } from "vitest";
import { type Backlog, type ExistingIssue, desiredIssues, diffIssue, findIssue, hasChanges, issueNumber } from "./issues";

function makeBacklog(): Backlog {
  return {
    project: {},
    milestones: [
      { id: "M1", title: "Capture", goal: "Capturer" },
      { id: "LATER", title: "Après", goal: "Plus tard" },
    ],
    epics: [
      { id: "E1", milestone: "M1", title: "Capturer ses tâches", description: "Dicter une tâche." },
      { id: "E9", milestone: "LATER", title: "Champs enrichis", description: "Priorité." },
    ],
    stories: [
      { id: "US-1.1", epic: "E1", title: "Format", story: "En tant que…", criteria: ["Un type Task"], size: "S", status: "done" },
      { id: "US-1.2", epic: "E1", title: "Dicter", story: "En tant que…", criteria: [], size: "M", status: "in_progress" },
    ],
  };
}

/** Turns a desired issue into what GitHub would return once it is in sync. */
function asExisting(backlog: Backlog, id: string, number = 1): ExistingIssue {
  const d = desiredIssues(backlog).find((i) => i.id === id)!;
  return { number, title: d.title, body: d.body, state: d.state, labels: [...d.labels], milestone: d.milestone };
}

describe("desiredIssues", () => {
  it("creates one issue per epic and per story, with milestone and labels", () => {
    const issues = desiredIssues(makeBacklog());
    expect(issues.map((i) => i.id)).toEqual(["E1", "US-1.1", "US-1.2", "E9"]);
    const us12 = issues.find((i) => i.id === "US-1.2")!;
    expect(us12.title).toBe("US-1.2 — Dicter");
    expect(us12.milestone).toBe("M1 — Capture");
    expect(us12.labels).toEqual(["us", "taille:M", "en cours"]);
    expect(us12.parentId).toBe("E1");
    expect(us12.body).toContain("_À préciser avant de démarrer_");
  });

  it("closes done stories (criteria checked) and epics whose stories are all done", () => {
    const backlog = makeBacklog();
    const us11 = desiredIssues(backlog).find((i) => i.id === "US-1.1")!;
    expect(us11.state).toBe("closed");
    expect(us11.body).toContain("- [x] Un type Task");
    expect(desiredIssues(backlog).find((i) => i.id === "E1")!.state).toBe("open");

    backlog.stories[1].status = "done";
    expect(desiredIssues(backlog).find((i) => i.id === "E1")!.state).toBe("closed");
  });

  it("keeps an epic without stories open, labelled for later and without milestone", () => {
    const e9 = desiredIssues(makeBacklog()).find((i) => i.id === "E9")!;
    expect(e9.state).toBe("open");
    expect(e9.milestone).toBeUndefined();
    expect(e9.labels).toEqual(["epic", "plus tard"]);
  });
});

describe("findIssue", () => {
  it("prefers the URL saved in the backlog, then the id at the start of the title", () => {
    const backlog = makeBacklog();
    const us12 = desiredIssues(backlog).find((i) => i.id === "US-1.2")!;
    const renamed: ExistingIssue = { ...asExisting(backlog, "US-1.2", 7), title: "US-1.2 — Ancien titre" };
    const other: ExistingIssue = { ...asExisting(backlog, "US-1.1", 3) };

    expect(findIssue(us12, [other, renamed])?.number).toBe(7);
    us12.item.issue = "https://github.com/o/r/issues/3";
    expect(findIssue(us12, [other, renamed])?.number).toBe(3);
  });

  it("does not confuse US-1.1 with US-1.10", () => {
    const us11 = desiredIssues(makeBacklog()).find((i) => i.id === "US-1.1")!;
    const us110: ExistingIssue = { number: 9, title: "US-1.10 — Autre", body: "", state: "open", labels: [] };
    expect(findIssue(us11, [us110])).toBeUndefined();
  });
});

describe("diffIssue", () => {
  it("finds nothing to do when the issue is in sync, even with Windows line endings", () => {
    const backlog = makeBacklog();
    const current = asExisting(backlog, "US-1.2");
    current.body = current.body.replace(/\n/g, "\r\n");
    const want = desiredIssues(backlog).find((i) => i.id === "US-1.2")!;
    expect(hasChanges(diffIssue(want, current))).toBe(false);
  });

  it("updates title, labels, milestone and state, and keeps labels added by hand", () => {
    const backlog = makeBacklog();
    const current = { ...asExisting(backlog, "US-1.2"), labels: ["us", "taille:M", "en cours", "bug"] };
    backlog.stories[1].title = "Dicter une tâche";
    backlog.stories[1].status = "done";
    backlog.stories[1].size = "S";
    backlog.epics[0].milestone = "LATER";
    const want = desiredIssues(backlog).find((i) => i.id === "US-1.2")!;

    const changes = diffIssue(want, current);
    expect(changes.title).toBe("US-1.2 — Dicter une tâche");
    expect(changes.addLabels).toEqual(["taille:S", "plus tard"]);
    expect(changes.removeLabels).toEqual(["taille:M", "en cours"]);
    expect(changes.milestone).toBeNull();
    expect(changes.state).toBe("closed");
  });

  it("reopens an issue whose story is back to todo", () => {
    const backlog = makeBacklog();
    const current = asExisting(backlog, "US-1.1");
    backlog.stories[0].status = "todo";
    const want = desiredIssues(backlog).find((i) => i.id === "US-1.1")!;
    expect(diffIssue(want, current).state).toBe("open");
  });
});

describe("issueNumber", () => {
  it("reads the number at the end of an issue URL", () => {
    expect(issueNumber("https://github.com/o/r/issues/42")).toBe(42);
    expect(issueNumber(undefined)).toBeUndefined();
    expect(issueNumber("https://github.com/o/r/pull/42")).toBeUndefined();
  });
});
