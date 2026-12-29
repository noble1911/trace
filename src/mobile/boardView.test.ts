import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneBoard, PhoneBoardSummary, PhoneCard } from "../ipc/phoneBoards.ts";
import {
  columnAt,
  countLabel,
  countsOf,
  emptyColumnText,
  filterCards,
  leftOutText,
  sectionsOfBoards,
  startingColumn,
  timeOf,
  withMoved,
} from "./boardView.ts";

const card = (key: string, column: number, rest: Partial<PhoneCard> = {}): PhoneCard => ({
  key,
  title: `Card ${key}`,
  column,
  type: "Task",
  priority: "med",
  labels: [],
  assignee: null,
  isMine: false,
  ...rest,
});

const COLUMNS: PhoneBoard["columns"] = [
  { name: "To do", category: "new" },
  { name: "In progress", category: "indeterminate" },
  { name: "In review", category: "indeterminate" },
  { name: "Done", category: "done" },
];

const board = (cards: PhoneCard[]): PhoneBoard => ({
  key: "jira:1",
  name: "Web",
  tracker: "jira",
  sprint: null,
  columns: COLUMNS,
  cards,
  canAdd: false,
});

const summary = (key: string, tracker: PhoneBoardSummary["tracker"]): PhoneBoardSummary => ({
  key,
  name: key,
  tracker,
});

test("boards are listed by tracker, both in the computer's order", () => {
  const boards = [
    summary("custom:a", "custom"),
    summary("jira:1", "jira"),
    summary("custom:b", "custom"),
  ];
  assert.deepEqual(
    sectionsOfBoards(boards).map((s) => [s.tracker, s.boards.map((b) => b.key)]),
    [
      ["custom", ["custom:a", "custom:b"]],
      ["jira", ["jira:1"]],
    ]
  );
});

test("a board opens on its first in-progress column with cards", () => {
  assert.equal(startingColumn(board([card("A", 0), card("B", 2)])), 2);
  assert.equal(startingColumn(board([card("A", 0), card("B", 3)])), 0);
  assert.equal(startingColumn(board([])), 0);
});

test("a picked column is kept by name, and a renamed one falls back", () => {
  const b = board([card("B", 1)]);
  assert.equal(columnAt(b, "Done"), 3);
  assert.equal(columnAt(b, "Shipped"), 1);
  assert.equal(columnAt(b, null), 1);
});

test("search takes every word, in any field", () => {
  const cards = [
    card("WEB-1", 0, { title: "Fix the login", assignee: "Ada" }),
    card("WEB-2", 1, { title: "Fix the footer", labels: ["design"], isMine: true }),
  ];
  const keys = (search: string, isMineOnly = false) =>
    filterCards(cards, { search, isMineOnly }).map((c) => c.key);
  assert.deepEqual(keys("fix"), ["WEB-1", "WEB-2"]);
  assert.deepEqual(keys("ADA login"), ["WEB-1"]);
  assert.deepEqual(keys("web-2 design"), ["WEB-2"]);
  assert.deepEqual(keys("", true), ["WEB-2"]);
  assert.deepEqual(keys("login", true), []);
});

test("counts leave out cards the board doesn't show", () => {
  assert.deepEqual(
    countsOf(COLUMNS, [card("A", 0), card("B", 0), card("C", 3), card("D", -1)]),
    [2, 0, 0, 1]
  );
});

test("an empty column says why, and where the matches are", () => {
  assert.equal(
    emptyColumnText({ search: "", isMineOnly: false }, 4, 0),
    "No cards in this column."
  );
  assert.match(emptyColumnText({ search: "", isMineOnly: true }, 4, 0), /yours/);
  assert.equal(emptyColumnText({ search: "x", isMineOnly: false }, 0, 0), "Nothing matches.");
  assert.match(emptyColumnText({ search: "x", isMineOnly: false }, 1, 0), /1 card does/);
});

test("a board sent without all its cards never reads as complete", () => {
  assert.equal(countLabel(12, 0), "12");
  assert.equal(countLabel(12, 40), "12+");
  assert.match(leftOutText(1), /^1 card isn't/);
  assert.match(leftOutText(40), /^40 cards aren't/);
  assert.match(emptyColumnText({ search: "", isMineOnly: false }, 0, 40), /sent/);
  assert.match(emptyColumnText({ search: "x", isMineOnly: false }, 0, 40), /sent/);
});

test("a moved card is in its new column at once", () => {
  const b = board([card("A", 0), card("B", 0)]);
  assert.deepEqual(
    withMoved(b, "A", "Done").cards.map((c) => c.column),
    [3, 0]
  );
  assert.equal(withMoved(b, "A", "Shipped"), b);
});

test("Jira's timestamps are read, and nonsense isn't", () => {
  assert.equal(timeOf("2026-01-02T03:04:05.000+0000"), Date.UTC(2026, 0, 2, 3, 4, 5));
  assert.equal(timeOf("soon"), null);
  assert.equal(timeOf(null), null);
});
