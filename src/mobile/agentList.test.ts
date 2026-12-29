import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneAgent } from "../ipc/phones.ts";
import { lastSeen, sectionsOf, summaryOf } from "./agentList.ts";

const agent = (workspaceId: string, light: string, rest: Partial<PhoneAgent> = {}): PhoneAgent => ({
  workspaceId,
  kind: "session",
  title: workspaceId,
  sessionId: null,
  agent: "Claude",
  transport: "chat",
  repo: "trace",
  light,
  since: null,
  createdAt: null,
  ask: null,
  lastMessage: null,
  update: null,
  ...rest,
});

const LIST = [
  agent("local-4", "stopped", { kind: "ticket", title: "Fix the login", since: 9 }),
  agent("old", "ready", { since: 1 }),
  agent("asks", "attention", { since: 2 }),
  agent("early", "working", { since: 3 }),
  agent("late", "working", { since: 4, kind: "ticket" }),
];
const ids = (...of: Parameters<typeof sectionsOf>) =>
  sectionsOf(...of).map((s) => [s.title, s.agents.map((a) => a.workspaceId)]);

test("agents are grouped by what they need, the latest to change first", () => {
  assert.deepEqual(ids(LIST, "all", ""), [
    ["Needs you", ["asks"]],
    ["Working", ["late", "early"]],
    ["Ready and stopped", ["old", "local-4"]],
  ]);
});

test("a light this app doesn't know is still listed", () => {
  assert.deepEqual(ids([agent("a", "napping")], "all", ""), [["Ready and stopped", ["a"]]]);
});

test("tickets and everything else", () => {
  assert.deepEqual(ids(LIST, "tickets", ""), [
    ["Working", ["late"]],
    ["Ready and stopped", ["local-4"]],
  ]);
  assert.deepEqual(ids([agent("run", "working", { kind: "scheduled" })], "sessions", ""), [
    ["Working", ["run"]],
  ]);
});

test("search takes every word, and a ticket's key", () => {
  const found = [["Ready and stopped", ["local-4"]]];
  assert.deepEqual(ids(LIST, "all", "LOGIN fix"), found);
  assert.deepEqual(ids(LIST, "all", "local-4"), found);
  assert.deepEqual(ids(LIST, "all", "login nothing"), []);
});

test("a computer's line says what needs you first", () => {
  assert.deepEqual(summaryOf(LIST), { needs: "1 needs you", rest: "2 working" });
  assert.deepEqual(summaryOf([agent("a", "working"), agent("b", "ready")]), {
    needs: null,
    rest: "1 working · 1 ready",
  });
  assert.deepEqual(summaryOf([agent("a", "attention"), agent("b", "attention")]), {
    needs: "2 need you",
    rest: null,
  });
  assert.equal(summaryOf([agent("a", "stopped")]).rest, "Nothing running");
  assert.equal(summaryOf([]).rest, "No agents yet");
});

test("last seen gets coarser with age", () => {
  const now = new Date(2026, 5, 19, 15, 0).getTime();
  const seen = (...at: [number, number, number, number]) =>
    lastSeen(new Date(...at).getTime(), now, "en-GB");
  assert.equal(seen(2026, 5, 19, 9), "09:00");
  assert.equal(seen(2026, 5, 17, 9), "Wednesday");
  assert.equal(seen(2026, 4, 2, 9), "2 May");
});
