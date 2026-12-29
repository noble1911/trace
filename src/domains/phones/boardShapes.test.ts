// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BoardData, Issue } from "../issues/types.ts";
import { fitting, toPhoneBoard, toPhoneComments, toPhoneDescription } from "./boardShapes.ts";

const issue = (key: string, more: Partial<Issue> = {}): Issue => ({
  id: `id-${key}`,
  key,
  summary: `Summary ${key}`,
  statusId: "todo",
  statusName: "To do",
  statusCategory: "new",
  priority: "p2",
  issueType: "Task",
  labels: [],
  ...more,
});

const board = (issues: Issue[]): BoardData => ({
  boardId: "42",
  boardName: "Delivery",
  columns: [
    { name: "To do", statuses: [{ id: "todo", name: "To do", category: "new" }] },
    {
      name: "Doing",
      statuses: [
        { id: "prog", name: "In progress", category: "indeterminate" },
        { id: "blocked", name: "Blocked", category: "indeterminate" },
      ],
    },
    { name: "Done", statuses: [{ id: "done", name: "Done", category: "done" }] },
  ],
  issues,
});

const me = { accountId: "me", displayName: "Sam", initial: "S" };

describe("toPhoneBoard", () => {
  it("puts each card in the column that holds its status", () => {
    const { cards, columns } = toPhoneBoard(
      "jira:42",
      "jira",
      board([issue("A-1"), issue("A-2", { statusId: "blocked" }), issue("A-3", { statusId: "x" })]),
      "me"
    );
    assert.deepEqual(
      cards.map((c) => c.column),
      [0, 1, -1]
    );
    assert.deepEqual(columns[1], { name: "Doing", category: "indeterminate" });
  });

  it("knows whose cards are whose", () => {
    const issues = [
      issue("A-1", { assignee: me }),
      issue("A-2", { assignee: { ...me, accountId: "other" } }),
      issue("A-3"),
    ];
    const mine = (who: string | undefined) =>
      toPhoneBoard("jira:42", "jira", board(issues), who).cards.map((c) => c.isMine);
    assert.deepEqual(mine("me"), [true, false, false]);
    // Not knowing who's signed in makes nothing theirs, an unassigned card included.
    assert.deepEqual(mine(undefined), [false, false, false]);
  });

  it("takes new cards only on trace's own boards", () => {
    assert.equal(toPhoneBoard("jira:42", "jira", board([]), "me").canAdd, false);
    assert.equal(toPhoneBoard("custom:42", "custom", board([]), "me").canAdd, true);
  });

  it("leaves finished cards out first when they won't all fit, and says how many", () => {
    const done = { statusId: "done", statusCategory: "done" } as const;
    const data = board([issue("A-1", done), issue("A-2"), issue("A-3")]);
    const whole = toPhoneBoard("jira:42", "jira", data, "me");
    assert.deepEqual([whole.cards.length, whole.left], [3, 0]);
    const room = JSON.stringify(whole.cards.slice(1)).length + 2;
    const cut = toPhoneBoard("jira:42", "jira", data, "me", room);
    assert.deepEqual(
      cut.cards.map((c) => c.key),
      ["A-2", "A-3"]
    );
    assert.equal(cut.left, 1);
  });
});

describe("toPhoneComments", () => {
  const comment = (body: string) => ({ author: "Sam", isInternal: false, body });

  it("keeps them oldest first", () => {
    const { comments, olderComments } = toPhoneComments([comment("one"), comment("two")]);
    assert.deepEqual(
      comments.map((c) => c.body),
      ["one", "two"]
    );
    assert.equal(comments[0].at, null);
    assert.equal(olderComments, 0);
  });

  it("drops the oldest when they won't fit", () => {
    const { comments, olderComments } = toPhoneComments(
      [comment("x".repeat(500)), comment("new")],
      200
    );
    assert.deepEqual(
      comments.map((c) => c.body),
      ["new"]
    );
    assert.equal(olderComments, 1);
  });
});

describe("fitting", () => {
  it("counts bytes, not characters", () => {
    assert.equal(fitting(["é".repeat(10)], 20).length, 0);
    assert.equal(fitting(["e".repeat(10)], 20).length, 1);
  });
});

describe("toPhoneDescription", () => {
  it("sends one that fits as it is, and nothing for an empty one", () => {
    assert.equal(toPhoneDescription("## Why"), "## Why");
    assert.equal(toPhoneDescription(""), null);
    assert.equal(toPhoneDescription(undefined), null);
  });

  it("cuts one that would fill the answer, and says so", () => {
    const cut = toPhoneDescription("é".repeat(1000), 500) ?? "";
    assert.ok(cut.startsWith("é"));
    assert.ok(cut.length < 400);
    assert.match(cut, /too long to show here/);
  });
});
